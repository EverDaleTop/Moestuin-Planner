import { fmtEuro } from './money'
import { useMemo, useState } from 'react'
import type { Expense, Income } from './types'
import { useCollapseForm } from './useCollapseForm'
import {
	EXPENSE_CATEGORIES,
	INCOME_CATEGORIES,
	resolveCategory,
	resolveIncomeCategory,
	type ExpenseCategory,
} from './expenseCategories'
import { CategoryDropdown } from './CategoryDropdown'
import { ExpenseFormModal, type ExpenseFormData } from './ExpenseFormModal'
import { ConfirmModal } from './ConfirmModal'
import { SmoothHeight } from './SmoothHeight'
import { useFlip } from './useFlip'

type Mode = 'uit' | 'in'

/** Alles wat het overzicht nodig heeft; Expense en Income voldoen hier allebei aan. */
interface Entry {
	id: string
	description: string
	amount: number
	date: string
	category?: string
	assigneeId?: string
}

interface Props {
	expenses: Expense[]
	incomes: Income[]
	/** deelnemers van de tuin (eigenaar + gedeeld met) */
	members: { id: string; name: string }[]
	currentUserId?: string
	onAdd: (entry: Omit<Expense, 'id'>) => void
	onUpdate: (id: string, patch: Partial<Expense>) => void
	onRemove: (id: string) => void
	onAddIncome: (entry: Omit<Income, 'id'>) => void
	onUpdateIncome: (id: string, patch: Partial<Income>) => void
	onRemoveIncome: (id: string) => void
}

function todayStr(): string {
	return new Date().toISOString().slice(0, 10)
}

/** "+€12,50" voor inkomsten, "-€12,50" bij negatief, anders "€12,50" */
function fmtSigned(v: number, mode: Mode): string {
	const sign = v < 0 ? '-' : mode === 'in' ? '+' : ''
	return `${sign}${fmtEuro(Math.abs(v))}`
}

/** "2026-03" -> "maart 2026" */
function monthLabel(key: string): string {
	const [y, m] = key.split('-')
	const d = new Date(Number(y), Number(m) - 1, 1)
	return d.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })
}

function monthKey(date: string): string {
	return date.slice(0, 7)
}

function currentMonthKey(): string {
	return todayStr().slice(0, 7)
}

/** Laatste n maanden als reeks, oplopend, met totalen per soort. */
function monthlySeries(out: Entry[], inc: Entry[], months: number) {
	const now = new Date()
	const keys: string[] = []
	for (let i = months - 1; i >= 0; i--) {
		const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
		keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
	}
	const sumOut = new Map<string, number>(keys.map((k) => [k, 0]))
	const sumIn = new Map<string, number>(keys.map((k) => [k, 0]))
	for (const e of out) {
		const key = monthKey(e.date)
		if (sumOut.has(key)) sumOut.set(key, (sumOut.get(key) ?? 0) + e.amount)
	}
	for (const e of inc) {
		const key = monthKey(e.date)
		if (sumIn.has(key)) sumIn.set(key, (sumIn.get(key) ?? 0) + e.amount)
	}
	return keys.map((key) => ({
		key,
		label: new Date(Number(key.slice(0, 4)), Number(key.slice(5)) - 1, 1).toLocaleDateString('nl-NL', {
			month: 'short',
		}),
		out: sumOut.get(key) ?? 0,
		inc: sumIn.get(key) ?? 0,
	}))
}

export function ExpensesView({
	expenses,
	incomes,
	members,
	currentUserId,
	onAdd,
	onUpdate,
	onRemove,
	onAddIncome,
	onUpdateIncome,
	onRemoveIncome,
}: Props) {
	const sheet = useCollapseForm()
	const [mode, setMode] = useState<Mode>('uit')
	const [editEntry, setEditEntry] = useState<Entry | null>(null)
	const [q, setQ] = useState('')
	/** filter op categorie; '' = alles */
	const [catFilter, setCatFilter] = useState('')
	const [pendingDelete, setPendingDelete] = useState<Entry | null>(null)
	const [memberFilter, setMemberFilter] = useState('')

	const memberById = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members])
	const assigneeName = (e: Entry) =>
		e.assigneeId ? (memberById.get(e.assigneeId) ?? null) : null
	const memberOptions = useMemo(
		() => [
			{ key: '', label: 'Iedereen', icon: 'fa-user-group', tone: 'grey' },
			...members.map((m) => ({
				key: m.id,
				label: m.id === currentUserId ? `${m.name} (jij)` : m.name,
				icon: 'fa-user',
				tone: 'green',
			})),
		],
		[members, currentUserId]
	)

	const isUit = mode === 'uit'
	const cats: ExpenseCategory[] = isUit ? EXPENSE_CATEGORIES : INCOME_CATEGORIES
	const activeList: Entry[] = isUit ? expenses : incomes
	const resolve = (e: Entry): ExpenseCategory =>
		isUit ? resolveCategory(e.description, e.category) : resolveIncomeCategory(e.category)

	const totalUit = expenses.reduce((s, e) => s + e.amount, 0)
	const totalIn = incomes.reduce((s, e) => s + e.amount, 0)
	const saldo = totalIn - totalUit
	const monthNetto =
		incomes
			.filter((e) => monthKey(e.date) === currentMonthKey())
			.reduce((s, e) => s + e.amount, 0) -
		expenses
			.filter((e) => monthKey(e.date) === currentMonthKey())
			.reduce((s, e) => s + e.amount, 0)

	const switchMode = (m: Mode) => {
		setMode(m)
		setCatFilter('')
		setMemberFilter('')
		setEditEntry(null)
		sheet.closeForm()
	}

	/** gegroepeerd per maand, nieuwste maand eerst */
	const groups = useMemo(() => {
		const s = q.trim().toLowerCase()
		const resolveFn = isUit ? resolveCategory : (_d: string, c?: string) => resolveIncomeCategory(c)
		const list = activeList
			.filter((e) => !s || e.description.toLowerCase().includes(s) || (memberById.get(e.assigneeId ?? '') ?? '').toLowerCase().includes(s))
			.filter((e) => !catFilter || resolveFn(e.description, e.category).key === catFilter)
			.filter((e) => !memberFilter || (e.assigneeId ?? '') === memberFilter)
			.slice()
			.sort((a, b) => b.date.localeCompare(a.date))

		const out: { key: string; total: number; items: Entry[] }[] = []
		for (const e of list) {
			const key = monthKey(e.date)
			const last = out[out.length - 1]
			if (last && last.key === key) {
				last.items.push(e)
				last.total += e.amount
			} else {
				out.push({ key, total: e.amount, items: [e] })
			}
		}
		return out
	}, [activeList, q, catFilter, memberFilter, memberById, isUit])

	/** Wie is wat kwijt: totaal per deelnemer over de actieve lijst (uit of in). */
	const perMember = useMemo(() => {
		const sums = new Map<string, { name: string; total: number }>()
		for (const e of activeList) {
			const key = e.assigneeId ?? ''
			const name = key ? (memberById.get(key) ?? 'Onbekend') : 'Niet toegewezen'
			const cur = sums.get(key) ?? { name, total: 0 }
			cur.total += e.amount
			sums.set(key, cur)
		}
		return [...sums.entries()]
			.map(([key, v]) => ({ key: key || 'none', ...v }))
			.sort((a, b) => b.total - a.total)
	}, [activeList, memberById])

	/** Data voor de grafieken. */
	const months = useMemo(() => monthlySeries(expenses, incomes, 12), [expenses, incomes])
	const maxMonth = Math.max(...months.flatMap((m) => [m.out, m.inc]), 1)

	const categories = useMemo(() => {
		const sums = new Map<string, number>()
		for (const e of activeList) {
			const key = resolve(e).key
			sums.set(key, (sums.get(key) ?? 0) + e.amount)
		}
		return cats
			.filter((c) => sums.has(c.key))
			.map((c) => ({ ...c, total: sums.get(c.key) ?? 0 }))
			.sort((a, b) => b.total - a.total)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [activeList, mode])
	const hasCharts = expenses.length > 0 || incomes.length > 0

	const openNew = () => {
		setEditEntry(null)
		sheet.openForm()
	}
	const startEdit = (e: Entry) => {
		setEditEntry(e)
		sheet.openForm()
	}
	// editEntry blijft staan: anders verspringt het venster tijdens het sluiten.
	const closeForm = () => {
		sheet.closeForm()
	}
	/** Verwijderen zit in het bewerkvenster: eerst dat sluiten, dan bevestigen. */
	const askDelete = () => {
		if (!editEntry) return
		setPendingDelete(editEntry)
		closeForm()
	}
	const hasIncome = incomes.length > 0
	const maxCategory = Math.max(...categories.map((c) => c.total), 1)
	const tableRef = useFlip<HTMLTableElement>(
		groups.map((g) => `${g.key}:${g.items.map((e) => e.id).join()}`).join('|'),
	)
	const saveForm = (data: ExpenseFormData) => {
		if (editEntry) {
			if (isUit) onUpdate(editEntry.id, data)
			else onUpdateIncome(editEntry.id, data)
		} else {
			if (isUit) onAdd(data)
			else onAddIncome(data)
		}
		closeForm()
	}

	const removeEntry = (id: string) => {
		if (isUit) onRemove(id)
		else onRemoveIncome(id)
	}

	const emptyText = q.trim() || catFilter || memberFilter
		? `Geen ${isUit ? 'uitgaven' : 'inkomsten'} gevonden met deze zoekterm of filters.`
		: isUit
			? 'Nog geen uitgaven geregistreerd. Klik op "Uitgave toevoegen" om te beginnen.'
			: 'Nog geen inkomsten geregistreerd. Verkoop je oogst en leg het hier vast.'

	return (
		<div className='oogst-wrap exp-page'>
			<div className='oogst-head'>
				<div>
					<h1 className='oogst-title'>Uitgaven</h1>
					<p className='oogst-sub'>Wat de tuin kost en wat hij opbrengt.</p>
				</div>
				<div className='exp-head-actions'>
					<div className={`exp-mode exp-mode-${mode}`} role='group' aria-label='Uitgaven of inkomsten'>
						<button
							onClick={() => switchMode('uit')}
							aria-pressed={isUit}>
							Uitgaven
						</button>
						<button
							onClick={() => switchMode('in')}
							aria-pressed={!isUit}>
							Inkomsten
						</button>
					</div>
					<button className='oogst-add' onClick={openNew}>
						{/* Beide teksten houden plek, zodat de knop niet van breedte verspringt. */}
						<span className='exp-add-label'>
							<span aria-hidden={!isUit}>+ Uitgave toevoegen</span>
							<span aria-hidden={isUit}>+ Inkomst toevoegen</span>
						</span>
					</button>
				</div>
			</div>

			<div className='oogst-stats'>
				<div className={`oogst-stat oogst-stat-hero ${saldo < 0 ? 'oogst-stat-negative' : ''}`}>
					<div className='oogst-stat-label'>Saldo</div>
					<div className='oogst-stat-value'>{fmtSigned(saldo, 'uit')}</div>
				</div>
				<div className='oogst-stat'>
					<div className='oogst-stat-label'>Uitgaven</div>
					<div className='oogst-stat-value'>{fmtEuro(totalUit)}</div>
				</div>
				<div className='oogst-stat'>
					<div className='oogst-stat-label'>Inkomsten</div>
					<div className='oogst-stat-value'>{fmtEuro(totalIn)}</div>
				</div>
				<div className='oogst-stat'>
					<div className='oogst-stat-label'>Deze maand</div>
					<div className='oogst-stat-value'>{fmtSigned(monthNetto, 'uit')}</div>
				</div>
			</div>

			<ExpenseFormModal
				mounted={sheet.mounted}
				open={sheet.open}
				edit={editEntry}
				mode={mode}
				members={members}
				currentUserId={currentUserId}
				onClose={closeForm}
				onDelete={askDelete}
				onSave={saveForm}
			/>

			{hasCharts && (
				<div className='hv-charts'>
					<section className='hv-panel'>
						<div className='exp-panel-head'>
							<h2 className='hv-title'>Per maand</h2>
							{hasIncome && (
								<div className='exp-key'>
									<span><i className='is-out' aria-hidden='true' /> Uitgaven</span>
									<span><i className='is-in' aria-hidden='true' /> Inkomsten</span>
								</div>
							)}
						</div>
						<div className='hv-months'>
							{months.map((m, i) => {
								const full = monthLabel(m.key)
								const top = Math.max(m.out, m.inc)
								const any = top > 0
								const best = any && top === maxMonth
								const bars = hasIncome
									? [{ k: 'out', v: m.out }, { k: 'in', v: m.inc }]
									: [{ k: 'out', v: m.out }]
								return (
									<div
										key={m.key}
										className={`hv-month${i === months.length - 1 ? ' is-now' : ''}`}
										tabIndex={any ? 0 : undefined}
										role='img'
										aria-label={`${full}: ${fmtEuro(m.out)} uitgaven, ${fmtEuro(m.inc)} inkomsten`}>
										<div className='hv-month-plot exp-plot'>
											{bars.map((b) =>
												b.v > 0 ? (
													<div
														key={b.k}
														className={`hv-month-bar is-${b.k}`}
														style={{ height: `${Math.max((b.v / maxMonth) * 100, 2)}%` }}>
														{best && b.v === maxMonth && <span className='hv-month-val'>{fmtEuro(b.v)}</span>}
													</div>
												) : null,
											)}
											{any && (
												<span
													className={`hv-tip${i < 2 ? ' is-left' : i > 9 ? ' is-right' : ''}`}
													style={{ bottom: `calc(${Math.max((top / maxMonth) * 100, 2)}% + 10px)` }}
													aria-hidden='true'>
													<span className='hv-tip-title'>{full}</span>
													<span className='hv-tip-row'>
														<i className='is-out' /> Uitgaven <strong>{fmtEuro(m.out)}</strong>
													</span>
													{hasIncome && (
														<span className='hv-tip-row'>
															<i className='is-in' /> Inkomsten <strong>{fmtEuro(m.inc)}</strong>
														</span>
													)}
												</span>
											)}
										</div>
										<span className='hv-month-name'>{m.label.replace('.', '')}</span>
									</div>
								)
							})}
						</div>
					</section>

					<section className='hv-panel'>
						<h2 className='hv-title'>Per categorie</h2>
						<SmoothHeight>
							<div key={mode} className='exp-swap'>
								{categories.length === 0 ? (
									<p className='exp-none'>Nog geen {isUit ? 'uitgaven' : 'inkomsten'}.</p>
								) : (
									<ul className='hv-crops'>
										{categories.map((c) => (
											<li key={c.key} className='hv-crop'>
												<div className='hv-crop-body'>
													<div className='hv-crop-line'>
														<span className='hv-crop-name'>{c.label}</span>
														<span className='hv-crop-kg'>{fmtEuro(c.total)}</span>
													</div>
													<div className='hv-crop-track'>
														<div
															className={`hv-crop-fill is-${isUit ? 'out' : 'in'}`}
															style={{ width: `${(c.total / maxCategory) * 100}%` }}
														/>
													</div>
												</div>
											</li>
										))}
									</ul>
								)}
								{perMember.length > 0 && members.length > 1 && (
									<>
										<h3 className='exp-subtitle'>Per persoon</h3>
										<ul className='exp-people'>
											{perMember.map((m) => (
												<li key={m.key}>
													<span>{m.key === currentUserId ? 'Jij' : m.name}</span>
													<strong>{fmtEuro(m.total)}</strong>
												</li>
											))}
										</ul>
									</>
								)}
							</div>
						</SmoothHeight>
					</section>
				</div>
			)}

			<div className='bood-toolbar'>
				<label className='oogst-search-label'>
					<i className='fa-solid fa-magnifying-glass' />
					<input
						className='oogst-search-input'
						value={q}
						onChange={(e) => setQ(e.target.value)}
						placeholder={isUit ? 'Zoek in uitgaven…' : 'Zoek in inkomsten…'}
						aria-label={isUit ? 'Zoek in uitgaven' : 'Zoek in inkomsten'}
					/>
				</label>
				<div className='bood-filters'>
					<div>
						<CategoryDropdown
							id='exp-catfilter'
							noIcons
							categories={[{ key: '', label: 'Alle categorieën', icon: 'fa-layer-group', tone: 'grey' }, ...cats]}
							value={catFilter}
							onChange={setCatFilter}
						/>
					</div>
					{members.length > 1 && (
						<div>
							<CategoryDropdown
								id='exp-memberfilter'
								noIcons
								categories={memberOptions}
								value={memberFilter}
								onChange={setMemberFilter}
							/>
						</div>
					)}
				</div>
			</div>

			<div className='hv-panel hv-table-panel'>
				<SmoothHeight>
					<div key={mode} className='exp-swap'>
						{groups.length === 0 ? (
							<div className='oogst-empty'>
								<i className={`fa-solid ${isUit ? 'fa-receipt' : 'fa-sack-dollar'}`} />
								<p>{emptyText}</p>
							</div>
						) : (
								<table className='hv-table' ref={tableRef}>
									<thead>
										<tr>
											<th scope='col'>Omschrijving</th>
											<th scope='col' className='hv-col-date'>Datum</th>
											<th scope='col' className='hv-col-price'>Categorie</th>
											<th scope='col' className='hv-col-price'>Voor</th>
											<th scope='col' className='hv-num'>Bedrag</th>
										</tr>
									</thead>
									{groups.map((group) => (
										<tbody key={group.key}>
											<tr className='hv-group' data-flip={group.key}>
												<th scope='rowgroup'>{monthLabel(group.key)}</th>
												<td className='hv-col-date' />
												<td className='hv-col-price' />
												<td className='hv-col-price' />
												<td className='hv-num'>{fmtSigned(group.total, mode)}</td>
											</tr>
											{group.items.map((e) => {
												const cat = resolve(e)
												const name = assigneeName(e)
												const who = name ? (e.assigneeId === currentUserId ? 'Jou' : name) : null
												const day = new Date(e.date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })
												return (
													<tr
														key={e.id}
														data-flip={e.id}
														className='hv-row'
														onClick={(ev) => {
															if (!(ev.target as HTMLElement).closest('button')) startEdit(e)
														}}>
														<td>
															<div className='hv-name-text'>
																<button
																	type='button'
																	className='hv-name-btn'
																	onClick={() => startEdit(e)}
																	aria-label={`${e.description} bewerken`}>
																	{e.description}
																</button>
																<span className='hv-name-date'>
																	{[day, cat.label, who && `voor ${who === 'Jou' ? 'jou' : who}`].filter(Boolean).join(' · ')}
																</span>
															</div>
														</td>
														<td className='hv-col-date'>{day}</td>
														<td className='hv-col-price'>{cat.label}</td>
														<td className='hv-col-price'>{who ?? '–'}</td>
														<td className='hv-num hv-strong'>{fmtSigned(e.amount, mode)}</td>
													</tr>
												)
											})}
										</tbody>
									))}
								</table>
						)}
					</div>
				</SmoothHeight>
			</div>
			<ConfirmModal
				open={pendingDelete !== null}
				title={isUit ? 'Uitgave verwijderen?' : 'Inkomst verwijderen?'}
				message={
					pendingDelete ? (
						<>
							Weet je zeker dat je <strong>{pendingDelete.description}</strong> (
							{fmtSigned(pendingDelete.amount, mode)}) wilt verwijderen? Dit kan niet ongedaan
							worden gemaakt.
						</>
					) : (
						''
					)
				}
				onCancel={() => setPendingDelete(null)}
				onConfirm={() => {
					if (pendingDelete) removeEntry(pendingDelete.id)
					setPendingDelete(null)
				}}
			/>
		</div>
	)
}
