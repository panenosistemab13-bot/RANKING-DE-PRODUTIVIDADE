import { initializeApp, getApps, getApp } from "firebase/app";
import { getDatabase, ref, set, onValue, get, off } from "firebase/database";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore, doc, getDocFromServer } from "firebase/firestore";
import appletFirebaseConfig from "../../firebase-applet-config.json";
import { OperatorSummary } from "../types";

export const firebaseConfig = {
  ...appletFirebaseConfig,
  databaseURL: "https://ranking-produtividade-default-rtdb.firebaseio.com",
  measurementId: appletFirebaseConfig.measurementId || "G-6W668QBFPD"
};

// Singleton Firebase initialization
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const rtdb = getDatabase(app);
export const db = getFirestore(app, appletFirebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();


export interface FirebaseRankingData {
  operators: OperatorSummary[];
  activities?: string[];
  label: string;
  dataInicio?: string;
  dataFim?: string;
  updatedAt: string;
  totalOperators: number;
  totalProductivity: number;
  totalMovements: number;
}

const LOCAL_STORAGE_KEY_OPERATORS = 'saga_ranking_cached_operators';
const LOCAL_STORAGE_KEY_LABEL = 'saga_ranking_cached_label';

/**
 * Sanitiza objetos recursivamente para evitar erros no Firebase Realtime Database
 * (Remove chaves com '/', '.', '#', '$', '[', ']' e valores undefined)
 */
function sanitizeForFirebase(obj: any): any {
  if (obj === null || obj === undefined) return null;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeForFirebase);

  const clean: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    const safeKey = key.replace(/[\.\#\$\/\[\]]/g, '_');
    clean[safeKey] = sanitizeForFirebase(value);
  }
  return clean;
}

/**
 * Salva o ranking atual tanto no Firebase Realtime Database quanto no LocalStorage (cache imediato)
 */
export async function salvarRankingRealtime(
  operators: OperatorSummary[],
  label: string,
  dataInicio?: string,
  dataFim?: string
): Promise<void> {
  const totalProd = operators.reduce((acc, curr) => acc + curr.totalProductivity, 0);
  const totalMov = operators.reduce((acc, curr) => acc + curr.movements, 0);

  const payload: FirebaseRankingData = {
    operators,
    label,
    dataInicio,
    dataFim,
    updatedAt: new Date().toISOString(),
    totalOperators: operators.length,
    totalProductivity: totalProd,
    totalMovements: totalMov
  };

  // 1. Salva no localStorage para carregamento instantâneo sem flicker ao recarregar
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY_OPERATORS, JSON.stringify(operators));
    localStorage.setItem(LOCAL_STORAGE_KEY_LABEL, label);
  } catch (e) {
    console.warn("Erro ao salvar no LocalStorage:", e);
  }

  // 2. Salva no Firebase Realtime Database
  try {
    const rankingRef = ref(rtdb, "ranking_atual");
    const sanitized = sanitizeForFirebase(payload);
    await set(rankingRef, sanitized);
    console.log("[Firebase RTDB] Ranking salvo com sucesso em /ranking_atual!");
  } catch (err) {
    console.error("[Firebase RTDB] Falha ao salvar no Realtime Database:", err);
    throw err;
  }
}

/**
 * Registra o histórico da importação no Realtime Database
 */
export async function salvarHistoricoImportacao(
  fileName: string,
  totalPaginas: number,
  totalRegistros: number,
  totalColaboradores: number,
  colaboradores: any[]
): Promise<void> {
  try {
    const timestamp = Date.now();
    const histRef = ref(rtdb, `historico/${timestamp}`);
    const sanitized = sanitizeForFirebase({
      fileName,
      timestamp: new Date().toISOString(),
      totalPaginas,
      totalRegistros,
      totalColaboradores,
      colaboradores
    });
    await set(histRef, sanitized);
  } catch (e) {
    console.warn("[Firebase RTDB] Erro ao salvar histórico:", e);
  }
}

/**
 * Carrega os dados em cache local imediatamente ao abrir o app
 */
export function carregarCacheLocal(): { operators: OperatorSummary[]; label: string; activities?: string[] } | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY_OPERATORS);
    const label = localStorage.getItem(LOCAL_STORAGE_KEY_LABEL);
    const rawActivities = localStorage.getItem('saga_ranking_cached_activities');
    let activities: string[] | undefined = undefined;
    if (rawActivities) {
      try {
        activities = JSON.parse(rawActivities);
      } catch {}
    }
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return {
          operators: parsed,
          label: label || `SAGA (${parsed.length} Colab.)`,
          activities: Array.isArray(activities) ? activities : undefined
        };
      }
    }
  } catch (e) {
    console.warn("Erro ao ler LocalStorage:", e);
  }
  return null;
}

/**
 * Salva a URL do Web App do Google Apps Script no Firebase e LocalStorage
 */
export async function salvarWebAppUrl(url: string): Promise<void> {
  try {
    localStorage.setItem('saga_web_app_url', url);
    const urlRef = ref(rtdb, "config/webAppUrl");
    await set(urlRef, url);
    console.log("[Firebase RTDB] URL do WebApp salva:", url);
  } catch (err) {
    console.warn("[Firebase RTDB] Erro ao salvar URL do WebApp:", err);
  }
}

/**
 * Obtém a URL do Web App do Google Apps Script
 */
export async function obterWebAppUrl(): Promise<string | null> {
  try {
    const cached = localStorage.getItem('saga_web_app_url');
    if (cached) return cached;
    const urlRef = ref(rtdb, "config/webAppUrl");
    const snapshot = await get(urlRef);
    if (snapshot.exists()) {
      const val = snapshot.val();
      if (typeof val === 'string') {
        localStorage.setItem('saga_web_app_url', val);
        return val;
      }
    }
  } catch (err) {
    console.warn("[Firebase RTDB] Erro ao buscar URL do WebApp:", err);
  }
  return null;
}

/**
 * Limpa todos os dados de ranking do Firebase Realtime Database e LocalStorage
 */
export async function limparRankingRealtime(): Promise<void> {
  try {
    localStorage.removeItem(LOCAL_STORAGE_KEY_OPERATORS);
    localStorage.removeItem(LOCAL_STORAGE_KEY_LABEL);
  } catch (e) {
    console.warn("Erro ao limpar LocalStorage:", e);
  }

  try {
    const rankingRef = ref(rtdb, "ranking_atual");
    await set(rankingRef, null);
    console.log("[Firebase RTDB] Dados limpos com sucesso!");
  } catch (err) {
    console.error("[Firebase RTDB] Erro ao limpar ranking no Firebase:", err);
  }
}

/**
 * Normaliza os operadores recebidos do Firebase Realtime Database
 * Aceita tanto Array quanto Dicionário de objetos e mapeia formatos legados ou automáticos
 */
export function normalizarOperadoresFirebase(rawOperators: any): OperatorSummary[] {
  if (!rawOperators) return [];
  const list = Array.isArray(rawOperators) ? rawOperators : Object.values(rawOperators);
  if (!Array.isArray(list)) return [];

  return list
    .filter((item) => item && typeof item === 'object')
    .map((item: any, idx: number) => {
      const name = String(
        item.name ||
        item.colaborador ||
        item.COLABORADOR ||
        item.funcionario ||
        item.FUNCIONARIO ||
        item.FUNCIONÁRIO ||
        item.nome ||
        item.NOME ||
        `Colaborador ${idx + 1}`
      ).trim().toUpperCase();

      const rawProd = item.totalProductivity ?? item.produtividade ?? item.PRODUTIVIDADE ?? item.ordens ?? item.ORDENS ?? item.quantidade ?? item.QUANTIDADE ?? item.movements ?? 0;
      const prod = typeof rawProd === 'number' ? rawProd : (parseInt(String(rawProd).replace(/\D/g, ''), 10) || 0);

      const rawMov = item.movements ?? item.movimentacoes ?? item.MOVIMENTACOES ?? item.pecas ?? prod;
      const mov = typeof rawMov === 'number' ? rawMov : (parseInt(String(rawMov).replace(/\D/g, ''), 10) || prod);

      const rank = Number(item.rank ?? (idx + 1)) || (idx + 1);
      const turno = item.turno || item.TURNO || 'A';
      const topActivity = item.topActivity || 'MOVIMENTAÇÃO UMA';
      const activitiesCount = item.activitiesCount || { [topActivity]: prod };
      const sparkline = Array.isArray(item.sparkline) && item.sparkline.length > 0
        ? item.sparkline
        : [prod * 0.7, prod * 0.8, prod * 0.75, prod * 0.85, prod * 0.9, prod];

      return {
        rank,
        name,
        turno,
        totalProductivity: prod,
        movements: mov,
        participation: Number(item.participation || 0),
        trendGrowth: Number(item.trendGrowth || 8.5),
        sparkline,
        topActivity,
        activitiesCount,
        dataInicio: item.dataInicio,
        dataFim: item.dataFim,
        datas: item.datas,
        qtdOrdens: item.qtdOrdens,
        qtdPecas: item.qtdPecas,
        qtdLotes: item.qtdLotes,
        qtdServ: item.qtdServ,
        qtdItens: item.qtdItens,
        qtdEnd: item.qtdEnd,
        registros: item.registros,
        registrosDetalhados: item.registrosDetalhados
      } as OperatorSummary;
    });
}

/**
 * Busca os dados atuais do Firebase uma vez de forma direta
 */
export async function buscarRankingRealtime(): Promise<FirebaseRankingData | null> {
  try {
    const rankingRef = ref(rtdb, "ranking_atual");
    const snapshot = await get(rankingRef);
    if (snapshot.exists()) {
      const val = snapshot.val() as any;
      if (val) {
        const rawOps = val.operators ?? [];
        const normalizedOps = normalizarOperadoresFirebase(rawOps);
        const sheetActivities: string[] = Array.isArray(val.activities) ? val.activities : [];
        const dataObj: FirebaseRankingData = {
          ...val,
          operators: normalizedOps,
          activities: sheetActivities
        };
        // Atualiza cache local
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY_OPERATORS, JSON.stringify(normalizedOps));
          localStorage.setItem(LOCAL_STORAGE_KEY_LABEL, val.label || "Planilha Google Oficial");
          if (sheetActivities.length > 0) {
            localStorage.setItem('saga_ranking_cached_activities', JSON.stringify(sheetActivities));
          }
        } catch {}
        return dataObj;
      }
    }
  } catch (e) {
    console.warn("[Firebase RTDB] Erro em buscarRankingRealtime:", e);
  }
  return null;
}

/**
 * Assina atualizações em tempo real do ranking no Firebase via WebSocket (onValue)
 * Puxa instantaneamente do servidor sempre que houver alteração, adição ou deleção na planilha.
 */
export function ouvirRankingRealtime(
  onData: (data: FirebaseRankingData | null) => void,
  onError?: (error: Error) => void
): () => void {
  const rankingRef = ref(rtdb, "ranking_atual");

  const unsubscribe = onValue(
    rankingRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const val = snapshot.val() as any;
        if (val) {
          const rawOps = val.operators ?? [];
          const normalizedOps = normalizarOperadoresFirebase(rawOps);
          const sheetActivities: string[] = Array.isArray(val.activities) ? val.activities : [];
          const dataObj: FirebaseRankingData = {
            ...val,
            operators: normalizedOps,
            activities: sheetActivities
          };

          // Atualiza cache local instantâneo
          try {
            localStorage.setItem(LOCAL_STORAGE_KEY_OPERATORS, JSON.stringify(normalizedOps));
            localStorage.setItem(LOCAL_STORAGE_KEY_LABEL, val.label || "Planilha Google Oficial");
            if (sheetActivities.length > 0) {
              localStorage.setItem('saga_ranking_cached_activities', JSON.stringify(sheetActivities));
            }
          } catch (e) {
            console.warn("Erro ao salvar cache local:", e);
          }

          onData(dataObj);
        } else {
          onData(null);
        }
      } else {
        // Se a referência foi apagada no Firebase, limpa a tela imediatamente
        onData(null);
      }
    },
    (error) => {
      console.warn("[Firebase RTDB] Erro no listener em tempo real (onValue):", error);
      onError?.(error);
    }
  );

  return () => {
    try {
      off(rankingRef, "value", unsubscribe);
    } catch (e) {
      console.warn("Erro ao encerrar escuta Firebase:", e);
    }
  };
}
