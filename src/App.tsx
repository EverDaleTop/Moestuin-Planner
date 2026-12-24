import { freeLabel } from "./elementNames";
import { useEffect, useState, useCallback, useRef } from "react";
import type { AppData, Crop, Garden, GardenElement, CropAssignment, HarvestEntry, SowingEntry, Expense, Income, ShoppingItem, TodoItem, GardenObjectKey, GaasData, User } from "./types";
import { id, findFreeCropArea, roundM, PX_PER_M, cleanTestCrops, dedupeCatalog, DEFAULT_CROP_CATALOG, seedCatalog, topUpCatalog } from "./storage";
import {
  mergeCropAssignments,
  mergeGarden,
  normalizeGarden,
  normalizeTombstones,
  reviveDeleted,
  stableStringify,
  now as syncNow,
} from "./sync";
import { fitCropCounts } from "./cropIcons";
import { api, getToken, setToken, onUnauthorized, type MeResponse } from "./api";
import { realtime, type LiveCursor, type LiveUpdate, type PreviewPayload, type PresenceMember } from "./realtime";
import { GardenList } from "./GardenList";
import { InviteScreen } from "./InviteScreen";
import { GardenEditor } from "./GardenEditor";
import { ProfilePage } from "./ProfilePage";
import { LegalPage } from "./LegalPage";
import { UpdatesPage } from "./UpdatesPage";
import { gardenPath, isEditorTab, parseRoute, PROFILE_PATH, type EditorTab } from "./routes";
import { goBack, navigate, redirect, usePath } from "./navigation";
import { cropLabel, trackEvent, trackPage } from "./analytics";
import { usePageMeta } from "./pageMeta";
import { preloadCropIcons } from "./gpu/GpuCanvas";
import { AuthScreen } from "./AuthScreen";
import { useTheme } from "./useTheme";
import { objectDef } from "./gardenObjects";
import { lineTotal } from "./shopping";
import { guessCategory } from "./expenseCategories";
import { clearPhotos } from "./photoCache";
import "./App.css";

interface InviteTarget {
  gardenId: string;
  token: string;
}

const GARDENS_CACHE_KEY = "mp_gardens_cache_v1";
const EMPTY_CROPS: Crop[] = [];

interface GardensCache {
  user: User;
  userNames: Record<string, string>;
  gardens: Garden[];
  /** alleen voor oude caches: de vroegere algemene lijst */
  cropCatalog?: Crop[];
}

function readGardensCache(): GardensCache | null {
  try {
    const raw = localStorage.getItem(GARDENS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GardensCache>;
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.user || typeof parsed.user.id !== "string") return null;
    if (!Array.isArray(parsed.gardens)) return null;
    // Caches van vóór de per-tuin-lijst hebben geen eigen catalogus; die vult
    // de server bij de eerste sync met de bestaande (ontdubbelde) lijst.
    return {
      user: parsed.user as User,
      userNames:
        parsed.userNames && typeof parsed.userNames === "object" ? parsed.userNames : {},
      gardens: (parsed.gardens as Garden[]).map((g) => ({
        ...g,
        // Alleen een eigen lijst uit de cache gebruiken; oude caches hadden er
        // geen. De server vult die bij de eerste sync met de bestaande lijst.
        cropCatalog: Array.isArray(g.cropCatalog)
          ? cleanTestCrops(dedupeCatalog(g.cropCatalog), g.elements)
          : [],
      })),
    };
  } catch {
    return null;
  }
}

function writeGardensCache(snap: GardensCache): void {
  // Na uitloggen (ook in een ander tabblad) nooit alsnog een kopie wegschrijven.
  if (!getToken()) return;
  try {
    localStorage.setItem(GARDENS_CACHE_KEY, JSON.stringify(snap));
  } catch {
    try {
      const light: GardensCache = {
        ...snap,
        gardens: snap.gardens.map((g) => ({
          ...g,
          elements: [],
          harvests: [],
          sowings: [],
          expenses: [],
          incomes: [],
          shopping: [],
          todos: [],
        })),
      };
      localStorage.setItem(GARDENS_CACHE_KEY, JSON.stringify(light));
    } catch {
    }
  }
}

function clearGardensCache(): void {
  clearPhotos();
  try {
    localStorage.removeItem(GARDENS_CACHE_KEY);
  } catch {
  }
}

const LAST_GARDEN_KEY = "mp_last_garden";
const EDITOR_TAB_KEY = "mp_editor_tab";

function readLastGarden(): string | null {
  try {
    return localStorage.getItem(LAST_GARDEN_KEY);
  } catch {
    return null;
  }
}

function writeLastGarden(gardenId: string | null): void {
  try {
    if (gardenId) localStorage.setItem(LAST_GARDEN_KEY, gardenId);
    else localStorage.removeItem(LAST_GARDEN_KEY);
  } catch {
    // privaatmodus o.i.d.: gewoon niet onthouden
  }
}

/** Het tabblad waarmee een tuin vanuit het overzicht opent. */
function readEditorTab(): EditorTab {
  try {
    const saved = localStorage.getItem(EDITOR_TAB_KEY);
    return isEditorTab(saved) ? saved : "canvas";
  } catch {
    return "canvas";
  }
}

function writeEditorTab(tab: EditorTab): void {
  try {
    localStorage.setItem(EDITOR_TAB_KEY, tab);
  } catch {
    // privaatmodus o.i.d.: gewoon niet onthouden
  }
}

/** Bij het starten op `/` verder waar je was. Aanroepen vóór de eerste render. */
export function restoreLastGarden(): void {
  if (window.location.pathname !== "/" || !getToken()) return;
  const last = readLastGarden();
  if (last) redirect(gardenPath(last, readEditorTab()));
}

function parseInvite(): InviteTarget | null {
  const m = /^\/invite\/([^/]+)\/([^/]+)\/?$/.exec(window.location.pathname);
  return m ? { gardenId: m[1], token: m[2] } : null;
}

export default function App() {
  const [initialCache] = useState<GardensCache | null>(() => {
    try {
      // Zonder sessie nooit de cache als ingelogde staat tonen.
      return getToken() ? readGardensCache() : null;
    } catch {
      return null;
    }
  });
  const [booted, setBooted] = useState(() => initialCache !== null);
  const [listLoading, setListLoading] = useState(() => {
    try {
      return !!getToken();
    } catch {
      return false;
    }
  });
  const prevActiveRef = useRef<string | null | undefined>(undefined);
  const [user, setUser] = useState<User | null>(() => initialCache?.user ?? null);
  const [data, setData] = useState<AppData>(() =>
    initialCache ? { gardens: initialCache.gardens } : { gardens: [] }
  );
  const [userNames, setUserNames] = useState<Record<string, string>>(
    () => initialCache?.userNames ?? {}
  );
  // De URL bepaalt welk scherm open is; er is geen aparte state die kan afwijken.
  const path = usePath();
  const route = parseRoute(path);
  const activeId = route.kind === "garden" ? route.gardenId : null;
  const editorTab = route.kind === "garden" ? route.tab : null;
  const [presence, setPresence] = useState(0);
  const [presenceMembers, setPresenceMembers] = useState<PresenceMember[]>([]);
  const [livePreview, setLivePreview] = useState<{ gardenId: string; preview: PreviewPayload } | null>(null);
  /** Live muizen + selecties van andere editors (transient; tekent het canvas zelf). */
  const liveCursorsRef = useRef(new Map<string, LiveCursor>());
  const [invite, setInvite] = useState<InviteTarget | null>(() => parseInvite());
  const [theme, toggleTheme] = useTheme();

  const undoStack = useRef<AppData[]>([]);
  const redoStack = useRef<AppData[]>([]);

  /** Laatst bekende serverstand per tuin: alles wat hiervan afwijkt wordt (opnieuw) omhoog gestuurd. */
  const baseRef = useRef<Map<string, Garden>>(new Map());
  /** actieve tuin, ook leesbaar vanuit het realtime-effect */
  const activeGardenRef = useRef<string | null>(null);
  /** spiegel van `data`, voor de async push-logica */
  const dataRef = useRef(data);
  dataRef.current = data;
  /** debounce-timers en lopende pushes: nooit twee PUTs voor dezelfde tuin tegelijk */
  const pushTimerRef = useRef(new Map<string, number>());
  const pushingRef = useRef(new Set<string>());
  const lastMoveRef = useRef(0);
  /** eigen throttle voor previews, zodat die de sleep niet verdringen */
  const lastPreviewRef = useRef(0);
  /** nog te versturen sleep-stand (trailing edge van de throttle) */
  const pendingMoveRef = useRef(new Map<string, LiveUpdate[]>());
  const moveTimerRef = useRef(0);
  /** timer die een vastgebleven live-preview opruimt */
  const previewTimerRef = useRef(0);

  // Every data mutation goes through `mutate`, which snapshots the previous
  // state onto the undo stack (and clears redo, since the history forks).
  // Remote updates bypassen dit: die zijn geen eigen wijziging en horen niet
  // in de undo-geschiedenis thuis.
  const mutate = useCallback((updater: (d: AppData) => AppData) => {
    setData((prev) => {
      undoStack.current.push(prev);
      if (undoStack.current.length > 100) undoStack.current.shift();
      redoStack.current = [];
      return updater(prev);
    });
  }, []);

  const undo = useCallback(() => {
    const cur = dataRef.current;
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(cur);
    // reviveDeleted herstelt ook de gewassenlijst per tuin en ruimt de
    // bijbehorende tombstones op, zodat een undo altijd wint.
    const gardens = prev.gardens.map((g) => reviveDeleted(g, baseRef.current.get(g.id)));
    setData({ gardens });
  }, []);

  const redo = useCallback(() => {
    const cur = dataRef.current;
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(cur);
    const gardens = next.gardens.map((g) => reviveDeleted(g, baseRef.current.get(g.id)));
    setData({ gardens });
  }, []);

  // ----- authentication / boot -----
  const loadList = useCallback(async () => {
    try {
      const token = getToken();
      const res: MeResponse = await api.me();
      // Intussen uitgelogd of van account gewisseld: antwoord negeren.
      if (getToken() !== token) return;
      setUser(res.user);
      setUserNames(res.userNames);
      const fetched = res.gardens.map((g) =>
        normalizeGarden({ ...g, shopping: (g as Garden).shopping ?? [], sowings: (g as Garden).sowings ?? [] })
      );
      // Een tuin met een lege gewassenlijst (oude bug/oude versie) krijgt de
      // standaardgewassen terug. De serverstand blijft de basis, zodat de
      // sync-engine de reparatie vanzelf opslaat.
      const pool = res.cropCatalog?.length ? res.cropCatalog : DEFAULT_CROP_CATALOG;
      // Daarna krijgt elke tuin eenmalig de later toegevoegde standaardgewassen.
      const repaired = fetched.map((g) =>
        topUpCatalog({
          ...g,
          cropCatalog: seedCatalog(g.cropCatalog ?? [], pool, g.deleted?.catalog),
        })
      );
      // Lokaal werk dat nog onderweg is nooit weggooien: voeg samen met de
      // serverstand. Zonder lokale wijzigingen is dit een rechte overname.
      const localGardens = dataRef.current.gardens;
      const gardens = repaired.map((g) => {
        const local = localGardens.find((x) => x.id === g.id);
        return local ? mergeGarden(local, g, "b") : g;
      });
      for (const local of localGardens) {
        if (!gardens.some((g) => g.id === local.id)) gardens.push(local);
      }
      for (const g of fetched) baseRef.current.set(g.id, g);
      setData({ gardens });
      writeGardensCache({ user: res.user, userNames: res.userNames, gardens });
    } catch {
    }
  }, []);

  const reloadList = useCallback(async () => {
    setListLoading(true);
    try {
      await loadList();
    } finally {
      setListLoading(false);
    }
  }, [loadList]);

  useEffect(() => {
    const off = onUnauthorized(() => {
      realtime.disconnect();
      navigate(window.location.pathname, {
        update: () => {
          setUser(null);
          setData({ gardens: [] });
          setUserNames({});
        },
      });
      // Sessie verlopen, niet zelf uitgelogd: de cache blijft staan, want er
      // kan nog werk in zitten dat de server niet heeft.
    });
    if (!getToken()) {
      setBooted(true);
      return off;
    }
    if (initialCache) {
      for (const g of initialCache.gardens) baseRef.current.set(g.id, g);
    }
    void reloadList()
      .catch(() => setUser(null))
      .finally(() => setBooted(true));
    return off;
  }, [reloadList, initialCache]);

  const handleAuthed = useCallback(async (u: User, token: string) => {
    setToken(token);
    // Met dezelfde overgang als elke andere paginawissel.
    const enter = () =>
      navigate(window.location.pathname, {
        update: () => {
          setUser(u);
          setBooted(true);
        },
      });
    // Matching cache van dezelfde gebruiker: meteen tuinen tonen, daarna
    // pas op de achtergrond verversen.
    const cached = readGardensCache();
    if (cached && cached.user.id === u.id) {
      setData({ gardens: cached.gardens });
      setUserNames(cached.userNames);
      for (const g of cached.gardens) baseRef.current.set(g.id, g);
    } else {
      clearGardensCache();
      setData({ gardens: [] });
      setUserNames({});
      // Geen cache: op het inlogscherm wachten tot de tuinen er zijn, zodat
      // het overzicht in één keer compleet verschijnt. Bij een trage server
      // gaan we na 8 seconden toch door.
      await Promise.race([
        reloadList(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 8000)),
      ]);
      // Sessie intussen geweigerd: op het inlogscherm blijven.
      if (getToken() !== token) return;
      enter();
      return;
    }
    enter();
    void reloadList();
  }, [reloadList]);

  /** Sessie beëindigen en alles van deze gebruiker uit de browser wissen. */
  const endSession = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Sessie kan al verlopen/verwijderd zijn (bv. na account verwijderen).
    }
    realtime.disconnect();
    writeLastGarden(null);
    navigate("/", {
      replace: true,
      update: () => {
        setUser(null);
        setData({ gardens: [] });
        setUserNames({});
      },
    });
    for (const t of pushTimerRef.current.values()) window.clearTimeout(t);
    pushTimerRef.current.clear();
    baseRef.current.clear();
    undoStack.current = [];
    redoStack.current = [];
    clearGardensCache();
  }, []);

  const logout = useCallback(async () => {
    // Uitloggen wist de lokale kopie, dus eerst opslaan wat de server nog niet heeft.
    const unsaved = dataRef.current.gardens.filter((g) => {
      const base = baseRef.current.get(g.id);
      return !base || stableStringify(g) !== stableStringify(base);
    });
    if (unsaved.length > 0) {
      const saved = await Promise.race([
        Promise.all(unsaved.map((g) => api.putGarden(g))).then(
          () => true,
          () => false
        ),
        new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 5000)),
      ]);
      if (
        !saved &&
        !window.confirm(
          "Je laatste wijzigingen konden niet worden opgeslagen. Als je nu uitlogt, ben je ze kwijt. Toch uitloggen?"
        )
      ) {
        return;
      }
    }
    await endSession();
  }, [endSession]);

  const handleProfileUpdated = useCallback((u: User) => {
    setUser(u);
    setUserNames((prev) => ({ ...prev, [u.id]: u.username }));
    realtime.reconnect();
  }, []);

  useEffect(() => {
    if (!user) return;
    const t = window.setTimeout(() => {
      writeGardensCache({ user, userNames, gardens: data.gardens });
    }, 600);
    return () => window.clearTimeout(t);
  }, [user, userNames, data]);

  // ----- push-engine: eigen wijzigingen naar de server -----
  // Eén debounce per tuin, nooit twee PUTs tegelijk. Samen met de merge op de
  // server kan een eigen wijziging nooit meer andermans werk overschrijven en
  // kan een binnenkomende wijziging nooit meer eigen werk terugdraaien: wat
  // afwijkt van de serverstand wordt net zo lang opnieuw omhoog gestuurd tot
  // de server het bevestigd heeft.
  const pushGarden = useCallback(async (gardenId: string) => {
    if (pushingRef.current.has(gardenId)) return;
    const cur = dataRef.current.gardens.find((g) => g.id === gardenId);
    if (!cur) return;
    const base = baseRef.current.get(gardenId);
    if (base && stableStringify(cur) === stableStringify(base)) return;
    pushingRef.current.add(gardenId);
    try {
      const saved = await api.putGarden(cur);
      const norm = normalizeGarden(saved);
      baseRef.current.set(norm.id, norm);
      setData((prev) => {
        const local = prev.gardens.find((g) => g.id === norm.id);
        if (!local) return prev;
        // Tijdens de vlucht alweer bewerkt? Dan wint dat nieuwere werk mee.
        const adopted = mergeGarden(norm, normalizeGarden(local), "a");
        if (stableStringify(adopted) === stableStringify(local)) return prev;
        return {
          ...prev,
          gardens: prev.gardens.map((g) => (g.id === norm.id ? adopted : g)),
        };
      });
    } catch {
      // mislukt (offline o.i.d.): het sync-effect hieronder probeert het later opnieuw
    } finally {
      pushingRef.current.delete(gardenId);
    }
  }, []);

  const schedulePushGarden = useCallback(
    (gardenId: string, delay = 350) => {
      const t = pushTimerRef.current.get(gardenId);
      if (t) window.clearTimeout(t);
      pushTimerRef.current.set(
        gardenId,
        window.setTimeout(() => {
          pushTimerRef.current.delete(gardenId);
          void pushGarden(gardenId);
        }, delay)
      );
    },
    [pushGarden]
  );

  // ----- realtime (WebSocket) -----
  useEffect(() => {
    if (!user) return;
    realtime.connect();
    // De opruiming hieronder verbreekt de verbinding; bij een nieuwe ronde
    // (bijv. StrictMode of een rerender van dit effect) wist die ook de tuin.
    // Zonder dit blijft de socket open maar zit hij nergens in, en blijft het
    // bolletje eeuwig op "verbinden".
    realtime.setGarden(activeGardenRef.current);
    const stopWatchVisibility = realtime.watchVisibility();
    // Diagnose in de browserconsole: __mpLive()
    (window as unknown as { __mpLive?: () => unknown }).__mpLive = () => realtime.debug();
    (window as unknown as { __mpCursors?: () => unknown }).__mpCursors = () =>
      [...liveCursorsRef.current.values()];
    const off = realtime.onMessage((msg) => {
      if (msg.type === "garden") {
        const incoming = normalizeGarden({
          ...msg.garden,
          shopping: (msg.garden as Garden).shopping ?? [],
          sowings: (msg.garden as Garden).sowings ?? [],
        });
        // Serverstand bijwerken; wijkt ons lokale werk daarvan af, dan stuurt
        // het sync-effect dat vanzelf na (nooit andersom terugdraaien).
        baseRef.current.set(incoming.id, incoming);
        setLivePreview((cur) => (cur?.gardenId === incoming.id ? null : cur));
        setData((prev) => {
          const local = prev.gardens.find((g) => g.id === incoming.id);
          if (!local) return { ...prev, gardens: [...prev.gardens, incoming] };
          // Per item samenvoegen: nieuwer wint, deletes via tombstones. Ons
          // eigen nieuwere werk overleeft dit altijd.
          const merged = mergeGarden(local, incoming, "b");
          if (stableStringify(merged) === stableStringify(local)) return prev;
          return {
            ...prev,
            gardens: prev.gardens.map((g) => (g.id === incoming.id ? merged : g)),
          };
        });
      } else if (msg.type === "move") {
        const updates = msg.updates as LiveUpdate[];
        setData((prev) => {
          const g = prev.gardens.find((x) => x.id === msg.gardenId);
          if (!g) return prev;
          const base = baseRef.current.get(msg.gardenId);
          const baseById = new Map((base ?? g).elements.map((e) => [e.id, e]));
          const tombCrops = g.deleted?.crops ?? {};
          const byId = new Map(updates.map((u) => [u.id, u]));
          let changed = false;
          const elements = g.elements.map((e) => {
            const u = byId.get(e.id);
            if (!u) return e;
            const b = baseById.get(e.id);
            // Dit element lokaal bewerkt sinds de serverstand? Dan wint het
            // eigen werk en negeren we de sleep van de ander voor dit element.
            if (b && (e.updatedAt ?? 0) > (b.updatedAt ?? 0)) return e;
            changed = true;
            const next: GardenElement = { ...e };
            if (u.x !== undefined) next.x = u.x;
            if (u.y !== undefined) next.y = u.y;
            if (u.widthM !== undefined) next.widthM = u.widthM;
            if (u.heightM !== undefined) next.heightM = u.heightM;
            if (u.crops && next.type === "bed") {
              next.crops = mergeCropAssignments(
                e.crops ?? [],
                u.crops.map((c) => ({ ...c, updatedAt: 0 })),
                tombCrops
              );
            }
            return next;
          });
          if (!changed) return prev;
          const nextG: Garden = { ...g, elements };
          // Transient: meeschuiven met de basis zodat het sync-effect hier
          // geen PUT voor start; een echte eigen bewerking pusht het vanzelf mee.
          baseRef.current.set(msg.gardenId, normalizeGarden(nextG));
          return { ...prev, gardens: prev.gardens.map((x) => (x.id === msg.gardenId ? nextG : x)) };
        });
      } else if (msg.type === "preview") {
        if (msg.preview.kind === "clear") {
          window.clearTimeout(previewTimerRef.current);
          setLivePreview(null);
        } else {
          setLivePreview({ gardenId: msg.gardenId, preview: msg.preview });
          // vangnet: een preview die blijft hangen (tab op de achtergrond,
          // verbinding die net wegvalt) zelf opruimen i.p.v. permanent te
          // blijven staan als losse kopie.
          window.clearTimeout(previewTimerRef.current);
          previewTimerRef.current = window.setTimeout(() => setLivePreview(null), 4000);
        }
      } else if (msg.type === "cursor") {
        if (msg.userId !== user.id) {
          liveCursorsRef.current.set(msg.userId, {
            userId: msg.userId,
            username: msg.username,
            cursor: msg.cursor,
            selection: msg.selection ?? [],
            at: Date.now(),
          });
        }
      } else if (msg.type === "presence") {
        setPresence(msg.count);
        setPresenceMembers(msg.members ?? []);
        // Cursors van vertrokken editors meteen opruimen (verlies valt ook
        // weg via de 4s-verval in de tekenlus).
        const ids = new Set((msg.members ?? []).map((m) => m.userId));
        for (const uid of [...liveCursorsRef.current.keys()]) {
          if (!ids.has(uid)) liveCursorsRef.current.delete(uid);
        }
      } else if (msg.type === "kicked") {
        // toegang ingetrokken terwijl je meekeek: terug naar de lijst.
        // Het herladen regelt het terugkeer-effect hieronder.
        if (activeGardenRef.current === msg.gardenId) navigate("/", { replace: true });
        setPresence(0);
        setPresenceMembers([]);
      }
    });
    return () => {
      off();
      stopWatchVisibility();
      realtime.disconnect();
    };
  }, [user, loadList]);

  useEffect(() => {
    activeGardenRef.current = activeId;
    realtime.setGarden(activeId);
    if (activeId === null) {
      setPresence(0);
      setPresenceMembers([]);
    }
    // Ander canvas = andere muizen: oude cursors horen hier niet.
    liveCursorsRef.current.clear();
  }, [activeId]);

  // Onthoud de geopende tuin, en vergeet hem zodra je teruggaat naar de lijst.
  useEffect(() => {
    if (activeId) writeLastGarden(activeId);
    else if (user && path === "/") writeLastGarden(null);
  }, [activeId, path, user]);

  useEffect(() => {
    if (editorTab) writeEditorTab(editorTab);
  }, [editorTab]);

  // Een tuin die niet (meer) in je account zit: naar het overzicht. Pas als de
  // lijst geladen is, want een gedeelde tuin kan nog ontbreken in de cache.
  useEffect(() => {
    if (!user || listLoading || !activeId) return;
    if (!data.gardens.some((g) => g.id === activeId)) redirect("/");
  }, [user, listLoading, data.gardens, activeId]);

  // Iconen alvast laden, zodat het canvas ze meteen in het eerste beeld tekent.
  useEffect(() => {
    const icons = new Set<string | undefined>();
    for (const g of data.gardens) {
      const byId = new Map((g.cropCatalog ?? []).map((c) => [c.id, c.icon]));
      for (const e of g.elements) for (const c of e.crops) icons.add(byId.get(c.cropId));
    }
    preloadCropIcons(icons);
  }, [data.gardens]);

  // Re-fetch the list when returning to it, so newly shared gardens (and name
  // changes from others) appear. Alleen bij een echte terugkeer (editor ->
  // lijst): niet op de eerste mount, want de boot-load heeft de lijst dan
  // net al opgehaald.
  useEffect(() => {
    const prev = prevActiveRef.current;
    prevActiveRef.current = activeId;
    if (!user || !booted || activeId !== null) return;
    if (prev === undefined || prev === null) return;
    void reloadList();
  }, [user, booted, activeId, reloadList]);

  // ----- sync local edits to the server -----
  // Alles wat afwijkt van de laatst bekende serverstand wordt (met vertraging
  // en één tegelijk) omhoog gestuurd. Binnenkomende wijzigingen draaien eigen
  // werk nooit terug: die zijn al samengevoegd vóórdat dit effect kijkt, dus
  // wat hier nog afwijkt is per definitie eigen nieuwer werk.
  useEffect(() => {
    for (const g of data.gardens) {
      if (pushingRef.current.has(g.id)) continue;
      const base = baseRef.current.get(g.id);
      if (!base) {
        baseRef.current.set(g.id, normalizeGarden(g));
        continue;
      }
      if (stableStringify(normalizeGarden(g)) !== stableStringify(base)) {
        schedulePushGarden(g.id);
      }
    }
  }, [data, schedulePushGarden]);

  const sendLiveMove = useCallback((gId: string, updates: LiveUpdate[]) => {
    const now = Date.now();
    const since = now - lastMoveRef.current;
    if (since < 60) {
      // Trailing: de laatste stand mag nooit verdwijnen, anders ziet de andere
      // editor de eindpositie pas na een refresh. Bewaar hem en stuur hem zodra
      // het throttle-venster voorbij is.
      pendingMoveRef.current.set(gId, updates);
      if (!moveTimerRef.current) {
        moveTimerRef.current = window.setTimeout(() => {
          moveTimerRef.current = 0;
          lastMoveRef.current = Date.now();
          const pending = pendingMoveRef.current;
          pendingMoveRef.current = new Map();
          for (const [id, ups] of pending) realtime.sendMove(id, ups);
        }, 60 - since);
      }
      return;
    }
    lastMoveRef.current = now;
    // openstaande trailing update meteen mee, dan is één bericht genoeg
    const pending = pendingMoveRef.current;
    pendingMoveRef.current = new Map();
    for (const [id, ups] of pending) realtime.sendMove(id, ups);
    realtime.sendMove(gId, updates);
  }, []);

  const sendLivePreview = useCallback((gId: string, preview: PreviewPayload) => {
    // Een clear nooit weglaten: als die door de rate-limit zou vallen blijft
    // het preview-frame van de laatste sleep bij de andere editors staan
    // (zwevende kopieën van bed/gaas/gewas die niet meer verdwijnen).
    if (preview.kind !== "clear") {
      const now = Date.now();
      // eigen throttle: previews mogen niet met de sleep-berichten concurreren
      if (now - lastPreviewRef.current < 60) return;
      lastPreviewRef.current = now;
    }
    realtime.sendPreview(gId, preview);
  }, []);

  const garden = data.gardens.find((g) => g.id === activeId) ?? null;

  usePageMeta(route, garden?.name);
  useEffect(() => trackPage(path), [path]);

  const openGarden = useCallback((gardenId: string) => {
    navigate(gardenPath(gardenId, readEditorTab()));
  }, []);

  /** Gewassenlijst van de actieve tuin (elke tuin heeft er één). */
  const cropCatalog = garden?.cropCatalog ?? EMPTY_CROPS;

  const updateGarden = useCallback((gardenId: string, updater: (g: Garden) => Garden) => {
    mutate((d) => ({
      ...d,
      gardens: d.gardens.map((g) => (g.id === gardenId ? updater(g) : g)),
    }));
  }, [mutate]);

  const addGarden = useCallback(async (name: string) => {
    try {
      const g = await api.createGarden(name);
      trackEvent("Tuin", "Aangemaakt");
      const raw = normalizeGarden(g);
      const norm = {
        ...raw,
        cropCatalog: seedCatalog(raw.cropCatalog ?? [], DEFAULT_CROP_CATALOG, raw.deleted?.catalog),
      };
      // Als de server een lege lijst teruggaf, is de ruwe stand de basis zodat
      // de sync-engine de aangevulde lijst meteen omhoog stuurt.
      baseRef.current.set(raw.id, norm.cropCatalog.length === (raw.cropCatalog?.length ?? 0) ? norm : raw);
      navigate(gardenPath(norm.id, readEditorTab()), {
        update: () => setData((prev) => ({ ...prev, gardens: [...prev.gardens, norm] })),
      });
    } catch {
      // keep UI quiet; the list refresh picks up server state
    }
  }, []);

  const deleteGarden = useCallback((gId: string) => {
    trackEvent("Tuin", "Verwijderd");
    api.deleteGarden(gId).catch(() => {});
    baseRef.current.delete(gId);
    const t = pushTimerRef.current.get(gId);
    if (t) {
      window.clearTimeout(t);
      pushTimerRef.current.delete(gId);
    }
    const remove = () => mutate((d) => ({ ...d, gardens: d.gardens.filter((g) => g.id !== gId) }));
    if (activeGardenRef.current === gId) navigate("/", { replace: true, update: remove });
    else remove();
  }, [mutate]);

  const unshareGarden = useCallback(async (gardenId: string, userId: string) => {
    try {
      const g = await api.unshare(gardenId, userId);
      const norm = normalizeGarden(g);
      baseRef.current.set(norm.id, norm);
      setData((prev) => ({
        ...prev,
        gardens: prev.gardens.map((x) => (x.id === norm.id ? mergeGarden(x, norm, "b") : x)),
      }));
    } catch {
      // ignore
    }
  }, []);

  const onGardenUpdated = useCallback((g: Garden) => {
    const norm = normalizeGarden(g);
    baseRef.current.set(norm.id, norm);
    setData((prev) => ({
      ...prev,
      gardens: prev.gardens.some((x) => x.id === norm.id)
        ? prev.gardens.map((x) => (x.id === norm.id ? mergeGarden(x, norm, "b") : x))
        : [...prev.gardens, norm],
    }));
  }, []);

  /** Join via invite link, then open the garden and clean the URL. */
  const handleInviteJoined = useCallback(
    (g: Garden) => {
      trackEvent("Samenwerken", "Uitnodiging aangenomen");
      const norm = normalizeGarden(g);
      baseRef.current.set(norm.id, norm);
      navigate(gardenPath(norm.id), {
        replace: true,
        update: () => {
          setInvite(null);
          setData((prev) => {
            const exists = prev.gardens.some((x) => x.id === norm.id);
            return {
              ...prev,
              gardens: exists
                ? prev.gardens.map((x) => (x.id === norm.id ? mergeGarden(x, norm, "b") : x))
                : [...prev.gardens, norm],
            };
          });
        },
      });
    },
    []
  );

  const addElementAt = useCallback(
    (gId: string, type: "bed" | "path" | "veld", x: number, y: number, widthM: number, heightM: number) => {
      const same = data.gardens.find((g) => g.id === gId)?.elements.filter((e) => e.type === type) ?? [];
      const prefix = type === "bed" ? "Bed" : type === "veld" ? "Veld" : "Pad";
      const at = syncNow();
      const el: GardenElement = {
        id: id(),
        type,
        label: freeLabel(prefix, same.length + 1, same.map((e) => e.label)),
        x,
        y,
        widthM: Math.max(0.1, widthM),
        heightM: Math.max(0.1, heightM),
        color: type === "bed" ? BED_COLOR : type === "veld" ? VELD_COLOR : PATH_COLOR,
        crops: [],
        updatedAt: at,
      };
      updateGarden(gId, (g) => ({ ...g, elements: [...g.elements, el] }));
      return el.id;
    },
    [data.gardens, updateGarden]
  );

  const addObject = useCallback(
    (
      gId: string,
      object: GardenObjectKey,
      x: number,
      y: number,
      gaas?: GaasData
    ): string => {
      const at = syncNow();
      const elBase: GardenElement = {
        id: id(),
        type: "object",
        object,
        label: "",
        x: Math.round(x),
        y: Math.round(y),
        widthM: 0.1,
        heightM: 0.1,
        color: "#666666",
        crops: [],
        updatedAt: at,
      };
      if (object === "gaas" && gaas) {
        const el: GardenElement = {
          ...elBase,
          label: "Gaas",
          widthM: 0.1,
          heightM: 0.1,
          color: "#4f9a6a",
          gaas,
        };
        updateGarden(gId, (g) => ({ ...g, elements: [...g.elements, el] }));
        return el.id;
      }
      const def = objectDef(object);
      if (!def) return "";
      const size = def.radiusM ? def.radiusM * 2 : def.widthM;
      const el: GardenElement = {
        ...elBase,
        label: def.name,
        widthM: def.shape === "circle" ? size : def.widthM,
        heightM: def.shape === "circle" ? size : def.heightM,
        shape: def.shape,
        color: def.color,
      };
      updateGarden(gId, (g) => ({ ...g, elements: [...g.elements, el] }));
      return el.id;
    },
    [data.gardens, updateGarden]
  );

  const updateElement = useCallback(
    (gId: string, eId: string, patch: Partial<GardenElement>) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        elements: g.elements.map((e) => {
          if (e.id !== eId) return e;
          let next: Partial<GardenElement> = { ...patch };
          if (
            e.type === "bed" &&
            e.crops.length > 0 &&
            (patch.widthM !== undefined || patch.heightM !== undefined)
          ) {
            const ow = e.widthM || 1;
            const oh = e.heightM || 1;
            const nw = patch.widthM ?? e.widthM;
            const nh = patch.heightM ?? e.heightM;
            next.crops = e.crops.map((c) => {
              if (!c.area) return { ...c, updatedAt: at };
              return {
                ...c,
                updatedAt: at,
                area: {
                  x: c.area.x * (nw / ow),
                  y: c.area.y * (nh / oh),
                  w: c.area.w * (nw / ow),
                  h: c.area.h * (nh / oh),
                },
              };
            });
          }
          return { ...e, ...next, updatedAt: at };
        }),
      }));
    },
    [updateGarden]
  );

  /** Verwijder elementen, met tombstone zodat de delete overal doorkomt en
   *  nooit meer herrijst — maar andermans nieuwere werk blijft winnen. */
  const markDeletedElements = (g: Garden, ids: string[]): Garden => {
    const at = syncNow();
    const set = new Set(ids);
    const tomb = normalizeTombstones(g.deleted);
    for (const id of set) tomb.elements[id] = at;
    return {
      ...g,
      elements: g.elements.filter((e) => !set.has(e.id)),
      deleted: tomb,
    };
  };

  const removeElement = useCallback(
    (gId: string, eId: string) => {
      updateGarden(gId, (g) => markDeletedElements(g, [eId]));
    },
    [updateGarden]
  );

  const removeElements = useCallback(
    (gId: string, ids: string[]) => {
      mutate((d) => ({
        ...d,
        gardens: d.gardens.map((g) =>
          g.id === gId ? markDeletedElements(g, ids) : g
        ),
      }));
    },
    [mutate]
  );

  const applyElements = useCallback(
    (
      gId: string,
      updates: {
        id: string;
        x?: number;
        y?: number;
        widthM?: number;
        heightM?: number;
        crops?: CropAssignment[];
        gaas?: GaasData;
      }[]
    ) => {
      if (updates.length === 0) return;
      const at = syncNow();
      mutate((d) => ({
        ...d,
        gardens: d.gardens.map((g) => {
          if (g.id !== gId) return g;
          const byId = new Map(updates.map((u) => [u.id, u]));
          return {
            ...g,
            elements: g.elements.map((e) => {
              const u = byId.get(e.id);
              if (!u) return e;
              const next: Partial<GardenElement> = {};
              if (u.x !== undefined) next.x = u.x;
              if (u.y !== undefined) next.y = u.y;
              if (u.widthM !== undefined) next.widthM = u.widthM;
              if (u.heightM !== undefined) next.heightM = u.heightM;
              if (u.crops !== undefined) {
                next.crops = u.crops.map((c) => ({ ...c, updatedAt: at }));
              }
              if (u.gaas !== undefined) next.gaas = u.gaas;
              return { ...e, ...next, updatedAt: at };
            }),
          };
        }),
      }));
    },
    [mutate]
  );

  const duplicateElements = useCallback(
    (gId: string, ids: string[]) => {
      const at = syncNow();
      const all = data.gardens.find((g) => g.id === gId)?.elements ?? [];
      const srcs = all.filter((e) => ids.includes(e.id));
      // Een kopie van "Bed 14" krijgt een vrij nummer; eigen namen blijven staan.
      const taken = all.map((e) => e.label);
      const copyLabel = (label: string) => {
        const m = /^(Bed|Veld|Pad) (\d+)$/.exec(label.trim());
        if (!m) return label;
        const next = freeLabel(m[1], Number(m[2]) + 1, taken);
        taken.push(next);
        return next;
      };
      const copies: GardenElement[] = srcs.map((src) => ({
        ...src,
        id: id(),
        label: copyLabel(src.label),
        x: src.x + 30,
        y: src.y + 30,
        updatedAt: at,
        crops: src.crops.map((c) => ({ ...c, instanceId: id(), updatedAt: at })),
      }));
      updateGarden(gId, (g) => ({
        ...g,
        elements: [...g.elements, ...copies],
      }));
      return copies.map((c) => c.id);
    },
    [data.gardens, updateGarden]
  );

  /** Voegt een stuk gewas toe. Zonder `at` wordt automatisch het eerste vrije
   *  plekje in het bed gezocht; met `at` (in meters, bed-relatief) wordt het
   *  stuk daar geplaatst. */
  const addCropAt = useCallback(
    (
      gId: string,
      eId: string,
      cropId: string,
      at?: { x: number; y: number; w: number; h: number }
    ) => {
      const crop = cropCatalog.find((c) => c.id === cropId);
      if (!crop) return;
      const bed = data.gardens
        .find((g) => g.id === gId)
        ?.elements.find((e) => e.id === eId);
      if (!bed || bed.type !== "bed") return;

      const bedW = bed.widthM;
      const bedH = bed.heightM;
      const taken = bed.crops.map((c) => c.area).filter(Boolean) as {
        x: number;
        y: number;
        w: number;
        h: number;
      }[];

      let area: { x: number; y: number; w: number; h: number };
      if (at) {
        // binnen het bed klemmen en op 5 cm afronden
        const w = roundM(Math.max(0.1, Math.min(at.w, bedW)));
        const h = roundM(Math.max(0.1, Math.min(at.h, bedH)));
        const x = roundM(Math.max(0, Math.min(at.x, bedW - w)));
        const y = roundM(Math.max(0, Math.min(at.y, bedH - h)));
        area = { x, y, w, h };
      } else {
        area = findFreeCropArea(bedW, bedH, taken);
      }

      // Aantal bij vaste tussenafstand uit de maat afleiden (groter = meer).
      const fit = fitCropCounts(area.w, area.h, crop.rowSpacing, crop.plantSpacing, 0.1);
      const assignment: CropAssignment = {
        instanceId: id(),
        cropId,
        rows: fit.rows,
        cols: fit.cols,
        rowSpacing: crop.rowSpacing,
        plantSpacing: crop.plantSpacing,
        padding: 0.1,
        area,
        updatedAt: syncNow(),
      };
      updateGarden(gId, (g) => ({
        ...g,
        elements: g.elements.map((e) =>
          e.id === eId ? { ...e, crops: [...e.crops, assignment] } : e
        ),
      }));
      return assignment.instanceId;
    },
    [cropCatalog, data.gardens, updateGarden]
  );

  const updateCrop = useCallback(
    (gId: string, eId: string, instanceId: string, patch: Partial<CropAssignment>) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        elements: g.elements.map((e) =>
          e.id === eId
            ? {
                ...e,
                crops: e.crops.map((c) =>
                  c.instanceId === instanceId ? { ...c, ...patch, updatedAt: at } : c
                ),
              }
            : e
        ),
      }));
    },
    [updateGarden]
  );

  const removeCrop = useCallback(
    (gId: string, eId: string, instanceId: string) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        elements: g.elements.map((e) =>
          e.id === eId
            ? { ...e, crops: e.crops.filter((c) => c.instanceId !== instanceId) }
            : e
        ),
        deleted: { ...normalizeTombstones(g.deleted), crops: { ...g.deleted?.crops, [instanceId]: at } },
      }));
    },
    [updateGarden]
  );

  const duplicateCrop = useCallback(
    (gId: string, eId: string, instanceId: string): string | null => {
      const bed = data.gardens
        .find((g) => g.id === gId)
        ?.elements.find((e) => e.id === eId);
      const src = bed?.crops.find((c) => c.instanceId === instanceId);
      if (!src) return null;
      const copy: CropAssignment = {
        ...src,
        instanceId: id(),
        updatedAt: syncNow(),
        area: src.area
          ? { ...src.area, x: src.area.x + 0.1, y: src.area.y + 0.1 }
          : undefined,
      };
      updateGarden(gId, (g) => ({
        ...g,
        elements: g.elements.map((e) =>
          e.id === eId ? { ...e, crops: [...e.crops, copy] } : e
        ),
      }));
      return copy.instanceId;
    },
    [data.gardens, updateGarden]
  );

  const addCropToCatalog = useCallback((crop: Omit<Crop, "id">) => {
    if (!activeId) return;
    const full: Crop = { ...crop, id: id(), updatedAt: syncNow() };
    updateGarden(activeId, (g) => ({
      ...g,
      cropCatalog: [...(g.cropCatalog ?? []), full],
    }));
  }, [activeId, updateGarden]);

  const updateCropInCatalog = useCallback(
    (cropId: string, patch: Partial<Crop>) => {
      if (!activeId) return;
      const at = syncNow();
      updateGarden(activeId, (g) => ({
        ...g,
        cropCatalog: (g.cropCatalog ?? []).map((c) =>
          c.id === cropId ? { ...c, ...patch, updatedAt: at } : c
        ),
      }));
    },
    [activeId, updateGarden]
  );

  const removeCropFromCatalog = useCallback(
    (cropId: string) => {
      if (!activeId) return;
      const at = syncNow();
      updateGarden(activeId, (g) => ({
        ...g,
        cropCatalog: (g.cropCatalog ?? []).filter((c) => c.id !== cropId),
        deleted: {
          ...normalizeTombstones(g.deleted),
          catalog: { ...g.deleted?.catalog, [cropId]: at },
        },
      }));
    },
    [activeId, updateGarden]
  );

  const addHarvest = useCallback(
    (gId: string, entry: Omit<HarvestEntry, "id">) => {
      const full: HarvestEntry = { ...entry, id: id(), updatedAt: syncNow() };
      updateGarden(gId, (g) => ({ ...g, harvests: [...g.harvests, full] }));
    },
    [updateGarden]
  );

  const updateHarvest = useCallback(
    (gId: string, hId: string, patch: Partial<HarvestEntry>) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        harvests: g.harvests.map((h) => (h.id === hId ? { ...h, ...patch, updatedAt: at } : h)),
      }));
    },
    [updateGarden]
  );

  const removeHarvest = useCallback(
    (gId: string, hId: string) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        harvests: g.harvests.filter((h) => h.id !== hId),
        deleted: { ...normalizeTombstones(g.deleted), harvests: { ...g.deleted?.harvests, [hId]: at } },
      }));
    },
    [updateGarden]
  );

  const addSowing = useCallback(
    (gId: string, entry: Omit<SowingEntry, "id">) => {
      const full: SowingEntry = { ...entry, id: id(), updatedAt: syncNow() };
      updateGarden(gId, (g) => ({ ...g, sowings: [...(g.sowings ?? []), full] }));
    },
    [updateGarden]
  );

  const updateSowing = useCallback(
    (gId: string, sId: string, patch: Partial<SowingEntry>) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        sowings: (g.sowings ?? []).map((s) => (s.id === sId ? { ...s, ...patch, updatedAt: at } : s)),
      }));
    },
    [updateGarden]
  );

  const removeSowing = useCallback(
    (gId: string, sId: string) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        sowings: (g.sowings ?? []).filter((s) => s.id !== sId),
        deleted: { ...normalizeTombstones(g.deleted), sowings: { ...g.deleted?.sowings, [sId]: at } },
      }));
    },
    [updateGarden]
  );

  const addExpense = useCallback(
    (gId: string, entry: Omit<Expense, "id">) => {
      const full: Expense = { ...entry, id: id(), updatedAt: syncNow() };
      updateGarden(gId, (g) => ({ ...g, expenses: [...g.expenses, full] }));
    },
    [updateGarden]
  );

  const updateExpense = useCallback(
    (gId: string, eId: string, patch: Partial<Expense>) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        expenses: g.expenses.map((e) => (e.id === eId ? { ...e, ...patch, updatedAt: at } : e)),
      }));
    },
    [updateGarden]
  );

  const removeExpense = useCallback(
    (gId: string, eId: string) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        expenses: g.expenses.filter((e) => e.id !== eId),
        deleted: { ...normalizeTombstones(g.deleted), expenses: { ...g.deleted?.expenses, [eId]: at } },
      }));
    },
    [updateGarden]
  );

  const addIncome = useCallback(
    (gId: string, entry: Omit<Income, "id">) => {
      const full: Income = { ...entry, id: id(), updatedAt: syncNow() };
      updateGarden(gId, (g) => ({ ...g, incomes: [...(g.incomes ?? []), full] }));
    },
    [updateGarden]
  );

  const updateIncome = useCallback(
    (gId: string, iId: string, patch: Partial<Income>) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        incomes: (g.incomes ?? []).map((i) => (i.id === iId ? { ...i, ...patch, updatedAt: at } : i)),
      }));
    },
    [updateGarden]
  );

  const removeIncome = useCallback(
    (gId: string, iId: string) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        incomes: (g.incomes ?? []).filter((i) => i.id !== iId),
        deleted: { ...normalizeTombstones(g.deleted), incomes: { ...g.deleted?.incomes, [iId]: at } },
      }));
    },
    [updateGarden]
  );

  /** gewas dat met het gewas-gereedschap in bedden getekend wordt */
  const [activeCropId, setActiveCropId] = useState<string | null>(null);
  useEffect(() => {
    if (!cropCatalog.some((c) => c.id === activeCropId)) {
      setActiveCropId(cropCatalog[0]?.id ?? null);
    }
  }, [activeCropId, cropCatalog]);

  const addShopping = useCallback(
    (gId: string, entry: Omit<ShoppingItem, "id" | "createdAt" | "done">) => {
      const at = syncNow();
      const full: ShoppingItem = { ...entry, id: id(), createdAt: at, done: false, updatedAt: at };
      updateGarden(gId, (g) => ({ ...g, shopping: [...(g.shopping ?? []), full] }));
    },
    [updateGarden]
  );

  const updateShopping = useCallback(
    (gId: string, itemId: string, patch: Partial<ShoppingItem>) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        shopping: (g.shopping ?? []).map((s) => (s.id === itemId ? { ...s, ...patch, updatedAt: at } : s)),
      }));
    },
    [updateGarden]
  );

const removeShopping = useCallback(
    (gId: string, itemId: string) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        shopping: (g.shopping ?? []).filter((s) => s.id !== itemId),
        deleted: { ...normalizeTombstones(g.deleted), shopping: { ...g.deleted?.shopping, [itemId]: at } },
      }));
    },
    [updateGarden],
  );

  const addTodo = useCallback(
    (gId: string, entry: Omit<TodoItem, "id" | "createdAt" | "done" | "createdBy">) => {
      const at = syncNow();
      const full: TodoItem = { ...entry, id: id(), createdAt: at, done: false, createdBy: user?.id, updatedAt: at };
      updateGarden(gId, (g) => ({ ...g, todos: [...(g.todos ?? []), full] }));
    },
    [updateGarden, user]
  );

  const updateTodo = useCallback(
    (gId: string, todoId: string, patch: Partial<TodoItem>) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        todos: (g.todos ?? []).map((t) => (t.id === todoId ? { ...t, ...patch, updatedAt: at } : t)),
      }));
    },
    [updateGarden]
  );

  const removeTodo = useCallback(
    (gId: string, todoId: string) => {
      const at = syncNow();
      updateGarden(gId, (g) => ({
        ...g,
        todos: (g.todos ?? []).filter((t) => t.id !== todoId),
        deleted: { ...normalizeTombstones(g.deleted), todos: { ...g.deleted?.todos, [todoId]: at } },
      }));
    },
    [updateGarden]
  );

  /**
   * Afvinken op de boodschappenlijst boekt het product meteen als uitgave.
   * terugzetten haalt die uitgave er weer uit, zodat er geen dubbelingen
   * of weesuitgaven ontstaan.
   */
  const toggleShoppingDone = useCallback(
    (gId: string, item: ShoppingItem, done: boolean) => {
      if (done) {
        const amount = lineTotal(item);
        if (amount <= 0) return;
        addExpense(gId, {
          description: item.title,
          amount,
          date: new Date().toISOString().slice(0, 10),
          shoppingItemId: item.id,
          category: guessCategory(item.title),
          assigneeId: item.assigneeId,
        });
        return;
      }
      const garden = data.gardens.find((g) => g.id === gId);
      for (const e of garden?.expenses ?? []) {
        if (e.shoppingItemId === item.id) removeExpense(gId, e.id);
      }
    },
    [addExpense, data.gardens, removeExpense],
  );

  const openProfile = () => navigate(PROFILE_PATH);

  // Pagina's met een eigen adres. De app eromheen blijft draaien.
  if (route.kind === "legal") {
    return <LegalPage page={route.page} theme={theme} onToggleTheme={toggleTheme} />;
  }
  if (route.kind === "updates") {
    return (
      <UpdatesPage
        username={user?.username ?? null}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogout={logout}
        onOpenProfile={openProfile}
      />
    );
  }

  if (!booted && !user) return null;

  if (!user) {
    return (
      <AuthScreen theme={theme} onToggleTheme={toggleTheme} onAuthed={handleAuthed} />
    );
  }

  if (invite) {
    return (
      <InviteScreen
        gardenId={invite.gardenId}
        token={invite.token}
        theme={theme}
        onToggleTheme={toggleTheme}
        onJoined={handleInviteJoined}
        onCancel={() => navigate("/", { replace: true, update: () => setInvite(null) })}
      />
    );
  }

  if (route.kind === "profile") {
    return (
      <ProfilePage
        user={user}
        gardenCount={listLoading && data.gardens.length === 0 ? null : data.gardens.length}
        theme={theme}
        onToggleTheme={toggleTheme}
        onBack={() => goBack("/")}
        onLogout={logout}
        onAccountDeleted={endSession}
        onOpenProfile={openProfile}
        onProfileUpdated={handleProfileUpdated}
      />
    );
  }

  const listScreen = (
    <GardenList
      gardens={data.gardens}
      user={user}
      userNames={userNames}
      theme={theme}
      onToggleTheme={toggleTheme}
      onOpen={openGarden}
      onAdd={addGarden}
      onDelete={deleteGarden}
      onUnshare={unshareGarden}
      onGardenUpdated={onGardenUpdated}
      onLogout={logout}
      onOpenProfile={openProfile}
      loading={listLoading}
    />
  );

  if (!garden || !editorTab) return listScreen;

  return (
      <GardenEditor
      key={garden.id}
      garden={garden}
      tab={editorTab}
      onTabChange={(tab) => navigate(gardenPath(garden.id, tab))}
      catalog={cropCatalog}
      theme={theme}
      onToggleTheme={toggleTheme}
      presence={presence}
      presenceMembers={presenceMembers}
      currentUserId={user.id}
      userNames={userNames}
      username={user.username}
      onLogout={logout}
      onOpenProfile={openProfile}
      onUnshareMember={(userId) => unshareGarden(garden.id, userId)}
      onNameChange={(name) => updateGarden(garden.id, (g) => ({ ...g, name, updatedAt: syncNow() }))}
      onGardenUpdated={onGardenUpdated}
      onDeleteGarden={() => deleteGarden(garden.id)}
      onBack={() => navigate("/")}
      onAddFrame={(type, x, y, w, h) => {
        trackEvent("Canvas", "Getekend", type === "bed" ? "Bed" : type === "veld" ? "Veld" : "Pad");
        return addElementAt(garden.id, type, x, y, w, h);
      }}
      onAddObject={(key, x, y, gaas) => {
        trackEvent("Canvas", "Object geplaatst", key === "gaas" ? "Gaas" : objectDef(key)?.name);
        return addObject(garden.id, key, x, y, gaas);
      }}
      onUpdateElement={(eId, patch) => updateElement(garden.id, eId, patch)}
      onRemoveElement={(eId) => removeElement(garden.id, eId)}
      onRemoveElements={(ids) => removeElements(garden.id, ids)}
      onApplyElements={(updates) => applyElements(garden.id, updates)}
      onDuplicateElements={(ids) => {
        trackEvent("Canvas", "Gedupliceerd");
        return duplicateElements(garden.id, ids);
      }}
      onUpdateCrop={(eId, iId, patch) => updateCrop(garden.id, eId, iId, patch)}
      onRemoveCrop={(eId, iId) => removeCrop(garden.id, eId, iId)}
      onDuplicateCrop={(eId, iId) => duplicateCrop(garden.id, eId, iId)}
      onAddCropToCatalog={(crop) => {
        trackEvent("Gewassen", "Aan lijst toegevoegd", cropLabel(crop.name));
        addCropToCatalog(crop);
      }}
      onUpdateCropInCatalog={updateCropInCatalog}
      onRemoveCropFromCatalog={removeCropFromCatalog}
      onAddHarvest={(entry) => {
        trackEvent("Oogst", "Genoteerd", cropLabel(entry.cropName));
        return addHarvest(garden.id, entry);
      }}
      onUpdateHarvest={(hId, patch) => updateHarvest(garden.id, hId, patch)}
      onRemoveHarvest={(hId) => removeHarvest(garden.id, hId)}
      onAddSowing={(entry) => {
        trackEvent("Zaaien", "Genoteerd", cropLabel(entry.cropName));
        return addSowing(garden.id, entry);
      }}
      onUpdateSowing={(sId, patch) => updateSowing(garden.id, sId, patch)}
      onRemoveSowing={(sId) => removeSowing(garden.id, sId)}
      onAddExpense={(entry) => {
        trackEvent("Geld", "Uitgave toegevoegd");
        return addExpense(garden.id, entry);
      }}
      onUpdateExpense={(eId, patch) => updateExpense(garden.id, eId, patch)}
      onRemoveExpense={(eId) => removeExpense(garden.id, eId)}
      onAddIncome={(entry) => {
        trackEvent("Geld", "Inkomst toegevoegd");
        return addIncome(garden.id, entry);
      }}
      onUpdateIncome={(iId, patch) => updateIncome(garden.id, iId, patch)}
      onRemoveIncome={(iId) => removeIncome(garden.id, iId)}
      onAddCropAt={(eId, wx, wy, w, h) => {
        const bed = garden.elements.find((e) => e.id === eId);
        if (!bed) return undefined;
        const cropId = activeCropId ?? cropCatalog[0]?.id;
        if (!cropId) return undefined;
        trackEvent("Gewassen", "Geplant", cropLabel(cropCatalog.find((c) => c.id === cropId)?.name));
        return addCropAt(garden.id, eId, cropId, {
          x: (wx - bed.x) / PX_PER_M,
          y: (wy - bed.y) / PX_PER_M,
          w: w / PX_PER_M,
          h: h / PX_PER_M,
        });
      }}
      activeCropId={activeCropId}
      onSelectActiveCrop={setActiveCropId}
      onAddShopping={(entry) => {
        trackEvent("Boodschappen", "Toegevoegd");
        return addShopping(garden.id, entry);
      }}
      onUpdateShopping={(itemId, patch) => updateShopping(garden.id, itemId, patch)}
      onRemoveShopping={(itemId) => removeShopping(garden.id, itemId)}
      onToggleShoppingDone={(item, done) => {
        if (done) trackEvent("Boodschappen", "Afgevinkt");
        toggleShoppingDone(garden.id, item, done);
      }}
      onAddTodo={(entry) => {
        trackEvent("Taken", "Toegevoegd");
        return addTodo(garden.id, entry);
      }}
      onUpdateTodo={(todoId, patch) => {
        if (patch.done === true) trackEvent("Taken", "Afgerond");
        updateTodo(garden.id, todoId, patch);
      }}
      onRemoveTodo={(todoId) => removeTodo(garden.id, todoId)}
      onUndo={() => {
        trackEvent("Canvas", "Ongedaan gemaakt");
        undo();
      }}
      onRedo={redo}
      onLiveMove={(updates) => sendLiveMove(garden.id, updates)}
      onLivePreview={(preview) => sendLivePreview(garden.id, preview)}
      livePreview={livePreview?.gardenId === garden.id ? livePreview.preview : null}
    />
  );
}

const BED_COLOR = "#a17d5f";
const PATH_COLOR = "#d8cfc4";
/** omlijning van een veld: zichtbaar maar rustig, de vulling tekent het canvas zelf licht */
const VELD_COLOR = "#7d8aa1";
