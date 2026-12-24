import { fmtEuro } from "./money";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Crop, HarvestEntry } from './types'

import { useCollapseForm } from './useCollapseForm'
import { HarvestFormModal } from './HarvestFormModal'
import { ConfirmModal } from './ConfirmModal'
import { api } from './api'
import { CropGlyph } from './CropIconPicker'
import { useFlip } from './useFlip'

interface Props {
	catalog: Crop[]
	harvests: HarvestEntry[]
	/** gewassen die ergens in een bed staan; die zetten we vooraan in de suggestie */
	plantedCropIds?: Set<string>
	/** vanaf de zaaikalender: open het formulier met dit gewas al ingevuld */
	prefill?: { name: string; nonce: number } | null
	onAdd: (entry: Omit<HarvestEntry, 'id'>) => void
	onUpdate: (id: string, patch: Partial<HarvestEntry>) => void
	onRemove: (id: string) => void
}

function todayStr(): string {
	return new Date().toISOString().slice(0, 10)
}

/** Kilo's op z'n Nederlands, zonder overbodige nullen: 1,5 kg */
function fmtKg(v: number): string {
	return `${v.toLocaleString('nl-NL', { maximumFractionDigits: 2 })} kg`
}

/** Zoveel gewassen tonen we voordat de rest achter "Toon alle" gaat. */
const TOP_CROPS = 6

/** "2026-03" -> "maart 2026" */
function monthLabel(key: string): string {
	const [y, m] = key.split('-')
	const d = new Date(Number(y), Number(m) - 1, 1)
	return d.toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })
}

function monthKey(date: string): string {
	return date.slice(0, 7)
}

/** Laatste n maanden als reeks, oplopend, met kg en opbrengst per maand. */
function monthlySeries(harvests: HarvestEntry[], months: number) {
	const now = new Date()
	const keys: string[] = []
	for (let i = months - 1; i >= 0; i--) {
		const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
		keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
	}
	const kg = new Map<string, number>(keys.map((k) => [k, 0]))
	const money = new Map<string, number>(keys.map((k) => [k, 0]))
	for (const h of harvests) {
		const key = monthKey(h.date)
		if (kg.has(key)) {
			kg.set(key, (kg.get(key) ?? 0) + h.quantity)
			money.set(key, (money.get(key) ?? 0) + h.quantity * h.pricePerKg)
		}
	}
	return keys.map((key) => ({
		key,
		label: new Date(Number(key.slice(0, 4)), Number(key.slice(5)) - 1, 1).toLocaleDateString('nl-NL', {
			month: 'short',
		}),
		kg: kg.get(key) ?? 0,
		money: money.get(key) ?? 0,
	}))
}

/** Rond af op twee decimalen zonder de drijvende-komma-afronding van JS. */
function round2(v: number): number {
	return Math.round((v + Number.EPSILON) * 100) / 100
}

/** Vergelijkings sleutel voor het gewas, zodat "Tomaat" en "tomaat" samenvallen. */
function cropKey(name: string): string {
	return name.trim().toLowerCase()
}

/** Vaste kleuren voor gewassen die niet in de catalogus staan. */
const FREE_COLORS = [
	'#e5533d',
	'#3d9e5c',
	 '#d9a13b',
	'#7a6ff0',
	'#2f9fb5',
	'#c2557f',
	'#6b8f3a',
	'#8a6b4f',
]

/** Zet de gewasnaam, met terugval naar de catalogus bij oudere regels. */
function resolveCropName(h: HarvestEntry, byId: Map<string, Crop>): string {
	const own = h.cropName?.trim()
	if (own) return own
	if (h.cropId) {
		const c = byId.get(h.cropId)
		if (c) return c.name
	}
	return 'Gewas'
}

export function HarvestView({
	catalog,
	harvests,
	plantedCropIds,
	prefill,
	onAdd,
	onUpdate,
	onRemove,
}: Props) {
	const sheet = useCollapseForm()
	const [editEntry, setEditEntry] = useState<HarvestEntry | null>(null)
	const [pendingDelete, setPendingDelete] = useState<HarvestEntry | null>(null)
	const [q, setQ] = useState('')

	const [cropName, setCropName] = useState('')
	const [cropOpen, setCropOpen] = useState(false)
	const cropAnchorRef = useRef<HTMLDivElement | null>(null)
	const [qty, setQty] = useState('1')
	const [date, setDate] = useState(todayStr())
	const [price, setPrice] = useState('')
	/** true zodra de gebruiker de prijs per kg zelf heeft ingetypt */
	const [priceTouched, setPriceTouched] = useState(false)
	const [bio, setBio] = useState(false)

	// --- vergelijking met een supermarktproduct ---
	const [refUrl, setRefUrl] = useState('')
	const [refWeightKg, setRefWeightKg] = useState('')
	const [refStorePrice, setRefStorePrice] = useState<number | undefined>(undefined)
	const [refTitle, setRefTitle] = useState('')
	const [refImage, setRefImage] = useState<string | undefined>(undefined)
	const [refBusy, setRefBusy] = useState(false)
	const [refError, setRefError] = useState<string | null>(null)

	const totalKg = harvests.reduce((s, h) => s + h.quantity, 0)
	/** Alle ingevulde prijzen, net als de kolom Waarde in de tabel. */
	const totalValue = harvests.reduce((s, h) => s + h.quantity * h.pricePerKg, 0)

	const catalogById = useMemo(
		() => new Map(catalog.map((c) => [c.id, c] as const)),
		[catalog],
	)
	const catalogByName = useMemo(() => {
		const m = new Map<string, Crop>()
		for (const c of catalog) if (c.name) m.set(cropKey(c.name), c)
		return m
	}, [catalog])

	const cropNameOf = useCallback(
		(h: HarvestEntry) => resolveCropName(h, catalogById),
		[catalogById],
	)
	const cropColorOf = (name: string) => {
		const c = catalogByName.get(cropKey(name))
		if (c) return c.color
		let hash = 0
		for (const ch of cropKey(name)) hash = (hash * 31 + ch.charCodeAt(0)) | 0
		return FREE_COLORS[Math.abs(hash) % FREE_COLORS.length]
	}
	/** catalogus-icoonsleutel voor emoji-weergave (zelfde als de kalender) */
	const cropIconOf = (name: string) => catalogByName.get(cropKey(name))?.icon ?? undefined

	/** Live berekening voor de oogst die je nu invult. */
	const draftKg = parseFloat(qty) || 0
	const draftPrice = parseFloat(price) || 0
	const draftWeight = parseFloat(refWeightKg.replace(',', '.')) || 0
	const draftPerKg = refStorePrice !== undefined && draftWeight > 0 ? refStorePrice / draftWeight : null
	/** Zolang de gebruiker de prijs niet zelf heeft ingetypt, volgt hij de productlink. */
	const draftSaving =
		draftPerKg !== null && draftPrice > 0 ? draftKg * draftPrice : null
	/** Waarschuwt bij een onwaarschijnlijke prijs per kilo: supermarkten
	 *  verkopen per verpakking, dus dan klopt het gewicht waarschijnlijk niet. */
	const draftSuspicious = draftPerKg !== null && (draftPerKg > 25 || draftPerKg < 0.4)

	/**
	 * Zet "Prijs per kg" op de prijs per kilo van het supermarktproduct.
	 * Handmatig getypte waarden blijven staan; pas bij een nieuwe oogst
	 * neemt de link weer het voortouw.
	 */
	const applyStorePrice = (storePrice: number | undefined, weightKg: number) => {
		if (priceTouched) return
		if (storePrice === undefined || !(weightKg > 0)) return
		setPrice(String(round2(storePrice / weightKg)))
	}

	const fetchReference = async () => {
		if (!refUrl.trim()) {
			setRefError('Plak eerst een productlink.')
			return
		}
		if (!(draftWeight > 0)) {
			setRefError("Vul het gewicht van de verpakking in, bijv. 1 voor 1 kg of 0.5 voor 500 g.")
			return
		}
		setRefBusy(true)
		setRefError(null)
		try {
			const info = await api.previewLink(refUrl.trim())
			setRefTitle(info.title ?? '')
			setRefImage(info.image)
			setRefStorePrice(info.price)
			if (info.price === undefined) {
				setRefError('Prijs niet op de pagina gevonden — vul de prijs zelf in.')
			} else {
				applyStorePrice(info.price, draftWeight)
			}
		} catch (e: any) {
			setRefError(e?.message ?? 'Ophalen lukte niet. Vul de prijs zelf in.')
		} finally {
			setRefBusy(false)
		}
	}

	/** Gegroepeerd per maand, nieuwste eerst */
	const groups = useMemo(() => {
		const s = q.trim().toLowerCase()
		const list = harvests
			.filter((h) => !s || cropNameOf(h).toLowerCase().includes(s))
			.slice()
			.sort((a, b) => b.date.localeCompare(a.date))

		const out: { key: string; kg: number; money: number; items: HarvestEntry[] }[] = []
		for (const h of list) {
			const key = monthKey(h.date)
			const last = out[out.length - 1]
			if (last && last.key === key) {
				last.items.push(h)
				last.kg += h.quantity
				last.money += h.quantity * h.pricePerKg
			} else {
				out.push({ key, kg: h.quantity, money: h.quantity * h.pricePerKg, items: [h] })
			}
		}
		return out
	}, [harvests, q, cropNameOf])

	/** Data voor de grafiek. */
	const months = useMemo(() => monthlySeries(harvests, 12), [harvests])
	const maxKg = Math.max(...months.map((m) => m.kg), 1)

	/** Welke gewassen er daadwerkelijk geoogst zijn, met totaal per gewas. */
	const perCrop = useMemo(() => {
		const sums = new Map<string, { name: string; kg: number; money: number; n: number }>()
		for (const h of harvests) {
			const name = cropNameOf(h)
			const key = cropKey(name)
			const cur = sums.get(key) ?? { name, kg: 0, money: 0, n: 0 }
			cur.kg += h.quantity
			cur.money += h.quantity * h.pricePerKg
			cur.n += 1
			sums.set(key, cur)
		}
		return [...sums.entries()]
			.map(([key, v]) => ({
				key,
				name: v.name,
				color: cropColorOf(v.name),
				icon: cropIconOf(v.name),
				kg: v.kg,
				money: v.money,
				n: v.n,
			}))
			.sort((a, b) => b.kg - a.kg)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [harvests, cropNameOf])
	const maxCropKg = Math.max(...perCrop.map((c) => c.kg), 1)
	const hasCharts = harvests.length > 0
	const [allCrops, setAllCrops] = useState(false)
	const shownCrops = allCrops ? perCrop : perCrop.slice(0, TOP_CROPS)
	const tableRef = useFlip<HTMLTableElement>(
		groups.map((g) => `${g.key}:${g.items.map((h) => h.id).join()}`).join('|'),
	)

	const resetForm = () => {
		setCropName('')
		setQty('1')
		setDate(todayStr())
		setPrice('')
		setPriceTouched(false)
		setBio(false)
		setRefUrl('')
		setRefWeightKg('')
		setRefStorePrice(undefined)
		setRefTitle('')
		setRefImage(undefined)
		setRefError(null)
	}

	const canSave = cropName.trim() !== '' && parseFloat(qty) > 0

	const openNew = () => {
		setEditEntry(null)
		sheet.openForm()
	}
	const openEdit = (h: HarvestEntry) => {
		setEditEntry(h)
		sheet.openForm()
	}
	const closeForm = () => {
		sheet.closeForm()
	}
	// Edit pas wissen als de sheet echt weg is: anders flipt de modal tijdens
	// de sluit-animatie al naar "Nieuwe oogst" / "Toevoegen".
	useEffect(() => {
		if (!sheet.mounted) setEditEntry(null)
	}, [sheet.mounted])
	/** Verwijderen zit in het bewerkvenster: eerst dat sluiten, dan bevestigen. */
	const askDelete = () => {
		if (!editEntry) return
		setPendingDelete(editEntry)
		closeForm()
	}
	const saveForm = (data: Omit<HarvestEntry, 'id'>) => {
		if (editEntry) onUpdate(editEntry.id, data)
		else onAdd(data)
		closeForm()
	}

	const submit = () => {
		if (!canSave) return
		const weight = parseFloat(refWeightKg.replace(',', '.')) || 0
		const typed = cropName.trim()
		/** Link aan de catalogus als er een gewas met dezelfde naam bestaat, voor kleur en icoon. */
		const matched = catalogByName.get(cropKey(typed))
		const payload = {
			cropName: typed,
			cropId: matched?.id,
			quantity: parseFloat(qty),
			date,
			pricePerKg: parseFloat(price) || 0,
			isOrganic: bio,
			productUrl: refUrl.trim() || undefined,
			storePrice: refStorePrice,
			storeWeightKg: weight > 0 ? weight : undefined,
		}
		if (editEntry) {
			onUpdate(editEntry.id, payload)
			setEditEntry(null)
		} else {
			onAdd(payload)
		}
		resetForm()
		sheet.closeForm()
	}

	const startEdit = (h: HarvestEntry) => {
		setEditEntry(h)
		setCropName(cropNameOf(h))
		setQty(String(h.quantity))
		setDate(h.date)
		setPrice(h.pricePerKg > 0 ? String(h.pricePerKg) : '')
		setPriceTouched(h.pricePerKg > 0)
		setBio(h.isOrganic)
		setRefUrl(h.productUrl ?? '')
		setRefWeightKg(h.storeWeightKg ? String(h.storeWeightKg) : '')
		setRefStorePrice(h.storePrice)
		setRefTitle('')
		setRefImage(undefined)
		setRefError(null)
		sheet.openForm()
	}

	/** Vanaf de zaaikalender: formulier openen met het gewas al ingevuld. */
	useEffect(() => {
		if (!prefill) return
		resetForm()
		setCropName(prefill.name)
		setEditEntry(null)
		// het gewas staat er al helemaal in: suggestielijst meteen dicht,
		// er valt niets meer aan te klikken (opslaan koppelt op naam)
		setCropOpen(false)
		sheet.openForm()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [prefill])

	void [cropOpen, cropAnchorRef, refTitle, refImage, refBusy, refError, draftSaving, draftSuspicious, startEdit, submit, fetchReference]
	return (
		<div className="oogst-wrap">
			<div className="oogst-head">
				<div>
					<h1 className="oogst-title">Oogst</h1>
					<p className="oogst-sub">Wat je uit de tuin haalt, en wat het waard is.</p>
				</div>
				<button className="oogst-add" onClick={openNew}>
					+ Oogst toevoegen
				</button>
			</div>

			<div className="oogst-stats">
				<div className="oogst-stat oogst-stat-hero">
					<div className="oogst-stat-label">Geoogst</div>
					<div className="oogst-stat-value">{fmtKg(totalKg)}</div>
				</div>
				<div className="oogst-stat">
					<div className="oogst-stat-label">Waarde</div>
					<div className="oogst-stat-value">{fmtEuro(totalValue)}</div>
				</div>
				<div className="oogst-stat">
					<div className="oogst-stat-label">Aantal</div>
					<div className="oogst-stat-value">{harvests.length}</div>
				</div>
			</div>

			<HarvestFormModal
				mounted={sheet.mounted}
				open={sheet.open}
				edit={editEntry}
				catalog={catalog}
				plantedCropIds={plantedCropIds}
				prefill={prefill}
				onClose={closeForm}
				onDelete={askDelete}
				onSave={saveForm}
			/>

			{hasCharts && (
				<div className="hv-charts">
					<section className="hv-panel">
						<h2 className="hv-title">Oogst per maand</h2>
						<div className="hv-months">
							{months.map((m, i) => {
								const best = m.kg > 0 && m.kg === maxKg
								const full = monthLabel(m.key)
								return (
									<div
										key={m.key}
										className={`hv-month${i === months.length - 1 ? ' is-now' : ''}`}
										tabIndex={m.kg > 0 ? 0 : undefined}
										role="img"
										aria-label={`${full}: ${fmtKg(m.kg)}`}>
										<div className="hv-month-plot">
											{m.kg > 0 && (
												<div className="hv-month-bar" style={{ height: `${Math.max((m.kg / maxKg) * 100, 2)}%` }}>
													{best && <span className="hv-month-val">{fmtKg(m.kg)}</span>}
												</div>
											)}
											{m.kg > 0 && (
												<span
													className={`hv-tip${i < 2 ? ' is-left' : i > 9 ? ' is-right' : ''}`}
													style={{ bottom: `calc(${Math.max((m.kg / maxKg) * 100, 2)}% + 10px)` }}
													aria-hidden="true">
													<span className="hv-tip-title">{full}</span>
													<span className="hv-tip-row">Geoogst <strong>{fmtKg(m.kg)}</strong></span>
													{m.money > 0 && <span className="hv-tip-row">Waarde <strong>{fmtEuro(m.money)}</strong></span>}
												</span>
											)}
										</div>
										<span className="hv-month-name">{m.label.replace('.', '')}</span>
									</div>
								)
							})}
						</div>
					</section>

					<section className="hv-panel">
						<h2 className="hv-title">Per gewas</h2>
						<ul className="hv-crops">
							{shownCrops.map((c) => (
								<li key={c.key} className="hv-crop" title={`${c.n} keer geoogst${c.money > 0 ? ` · ${fmtEuro(c.money)}` : ''}`}>
									<CropGlyph iconKey={c.icon} cropName={c.name} />
									<div className="hv-crop-body">
										<div className="hv-crop-line">
											<span className="hv-crop-name">{c.name}</span>
											<span className="hv-crop-kg">{fmtKg(c.kg)}</span>
										</div>
										<div className="hv-crop-track">
											<div className="hv-crop-fill" style={{ width: `${(c.kg / maxCropKg) * 100}%` }} />
										</div>
									</div>
								</li>
							))}
						</ul>
						{perCrop.length > TOP_CROPS && (
							<button type="button" className="hv-more" onClick={() => setAllCrops((v) => !v)} aria-expanded={allCrops}>
								{allCrops ? 'Toon minder' : `Toon alle ${perCrop.length} gewassen`}
							</button>
						)}
					</section>
				</div>
			)}

			<label className="oogst-search-label">
				<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', flex: 'none' }}><circle cx="11" cy="11" r="7"></circle><path d="M16 16l4 4"></path></svg>
				<input className="oogst-search-input" type="text" placeholder="Zoek in oogst…" aria-label="Zoek in oogst" value={q} onChange={(e) => setQ(e.target.value)} />
			</label>

			{groups.length === 0 ? (
				<div className="oogst-card oogst-empty">
					<i className='fa-solid fa-carrot' />
					<p style={{ marginTop: 12 }}>
						{q.trim()
							? 'Geen oogst gevonden met die zoekterm.'
							: 'Nog geen oogst geregistreerd. Klik op "Oogst toevoegen" om te beginnen.'}
					</p>
				</div>
			) : (
				<div className="hv-panel hv-table-panel">
					<table className="hv-table" ref={tableRef}>
						<thead>
							<tr>
								<th scope="col">Gewas</th>
								<th scope="col" className="hv-col-date">Datum</th>
								<th scope="col" className="hv-num hv-col-price">Prijs per kg</th>
								<th scope="col" className="hv-num">Hoeveelheid</th>
								<th scope="col" className="hv-num">Waarde</th>
							</tr>
						</thead>
						{groups.map((group) => (
							<tbody key={group.key}>
								<tr className="hv-group" data-flip={group.key}>
									<th scope="rowgroup">{monthLabel(group.key)}</th>
									<td className="hv-col-date" />
									<td className="hv-col-price" />
									<td className="hv-num">{fmtKg(group.kg)}</td>
									<td className="hv-num">{group.money > 0 ? fmtEuro(group.money) : ''}</td>
								</tr>
								{group.items.map((h) => {
									const name = cropNameOf(h)
									const day = new Date(h.date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })
									return (
										<tr
											key={h.id}
											data-flip={h.id}
											className="hv-row"
											onClick={(e) => {
												if (!(e.target as HTMLElement).closest('a, button')) openEdit(h)
											}}>
											<td>
												<div className="hv-name">
													<CropGlyph iconKey={cropIconOf(name)} cropName={name} />
													<div className="hv-name-text">
														<button type="button" className="hv-name-btn" onClick={() => openEdit(h)} aria-label={`Oogst van ${name} bewerken`}>
															{name}
														</button>
														{h.isOrganic && <span className="hv-bio">Bio</span>}
														<span className="hv-name-date">{day}</span>
														{h.productUrl && (
															<a href={h.productUrl} target="_blank" rel="noopener noreferrer" className="hv-link">
																Vergeleken product
															</a>
														)}
													</div>
												</div>
											</td>
											<td className="hv-col-date">{day}</td>
											<td className="hv-num hv-col-price">{h.pricePerKg > 0 ? fmtEuro(h.pricePerKg) : '–'}</td>
											<td className="hv-num hv-strong">{fmtKg(h.quantity)}</td>
											<td className="hv-num hv-strong">{h.pricePerKg > 0 ? fmtEuro(h.quantity * h.pricePerKg) : '–'}</td>
										</tr>
									)
								})}
							</tbody>
						))}
					</table>
				</div>
			)}
			<ConfirmModal
				open={pendingDelete !== null}
				title="Oogst verwijderen?"
				message={
					pendingDelete ? (
						<>
							Weet je zeker dat je de oogst van <strong>{cropNameOf(pendingDelete)}</strong> (
							{pendingDelete.quantity} kg) wilt verwijderen? Dit kan niet ongedaan worden gemaakt.
						</>
					) : (
						''
					)
				}
				onCancel={() => setPendingDelete(null)}
				onConfirm={() => {
					if (pendingDelete) onRemove(pendingDelete.id)
					setPendingDelete(null)
				}}
			/>
		</div>
	)

}
