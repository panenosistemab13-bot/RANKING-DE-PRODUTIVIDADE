import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  Timestamp
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export const MASTER_ADMIN_EMAIL = 'panenosistemab13@gmail.com';
export const AUTHORIZED_EMAIL_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
export const EMAIL_MAX_LENGTH = 128;
export const NAME_MAX_LENGTH = 80;
const COLLECTION_NAME = 'authorized_emails';

export interface AuthorizedEmailRecord {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'operador';
  active: boolean;
  createdByUid: string;
  createdByEmail: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export function normalizeGoogleEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailToSafeId(email: string): string {
  return normalizeGoogleEmail(email).replace(/[^a-z0-9_-]/g, '_');
}

export function isMasterAdminEmail(email: string | null | undefined): boolean {
  return !!email && normalizeGoogleEmail(email) === MASTER_ADMIN_EMAIL;
}

/**
 * Garante que o administrador principal esteja registrado na coleção quando fizer login pela primeira vez
 */
export async function garantirMasterAdminCadastrado(): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email || !currentUser.emailVerified) return;

  const email = normalizeGoogleEmail(currentUser.email);
  if (email !== MASTER_ADMIN_EMAIL) return;

  const safeId = emailToSafeId(email);
  const docPath = `${COLLECTION_NAME}/${safeId}`;
  const docRef = doc(db, COLLECTION_NAME, safeId);

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      const displayName = (currentUser.displayName || 'Administrador SAGA').trim().slice(0, NAME_MAX_LENGTH) || 'Administrador SAGA';
      await setDoc(docRef, {
        email,
        name: displayName,
        role: 'admin',
        active: true,
        createdByUid: currentUser.uid,
        createdByEmail: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

/**
 * Verifica se o e-mail Google autenticado está cadastrado e ativo no aplicativo
 */
export async function verificarEmailGoogleAutorizado(emailInput: string): Promise<{
  authorized: boolean;
  record?: AuthorizedEmailRecord;
}> {
  const email = normalizeGoogleEmail(emailInput);
  if (!AUTHORIZED_EMAIL_REGEX.test(email) || email.length > EMAIL_MAX_LENGTH) {
    return { authorized: false };
  }

  const safeId = emailToSafeId(email);
  const docPath = `${COLLECTION_NAME}/${safeId}`;
  const docRef = doc(db, COLLECTION_NAME, safeId);

  if (email === MASTER_ADMIN_EMAIL) {
    try {
      await garantirMasterAdminCadastrado();
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return {
          authorized: true,
          record: { id: snap.id, ...(snap.data() as Omit<AuthorizedEmailRecord, 'id'>) }
        };
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
    return { authorized: true };
  }

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      return { authorized: false };
    }
    const data = snap.data() as Omit<AuthorizedEmailRecord, 'id'>;
    if (data.active !== true) {
      return { authorized: false };
    }
    return {
      authorized: true,
      record: { id: snap.id, ...data }
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

/**
 * Assina em tempo real a lista de e-mails Google cadastrados visível ao usuário autenticado
 */
export function ouvirEmailsCadastrados(
  onData: (records: AuthorizedEmailRecord[]) => void,
  onError?: (error: Error) => void
): () => void {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    onData([]);
    return () => {};
  }

  const currentEmail = normalizeGoogleEmail(currentUser.email);
  const isMaster = isMasterAdminEmail(currentEmail);

  const mapAndSort = (docs: AuthorizedEmailRecord[]) => {
    const sorted = [...docs].sort((a, b) => {
      if (isMasterAdminEmail(a.email) && !isMasterAdminEmail(b.email)) return -1;
      if (!isMasterAdminEmail(a.email) && isMasterAdminEmail(b.email)) return 1;
      return a.email.localeCompare(b.email, 'pt-BR');
    });
    onData(sorted);
  };

  if (isMaster) {
    const colRef = collection(db, COLLECTION_NAME);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const items: AuthorizedEmailRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AuthorizedEmailRecord, 'id'>)
        }));
        mapAndSort(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
        } catch (wrapped: any) {
          onError?.(wrapped);
        }
      }
    );
  }

  // Usuário autorizado padrão visualiza seu próprio registro e os que ele cadastrou
  const ownSafeId = emailToSafeId(currentEmail);
  let createdByMe: AuthorizedEmailRecord[] = [];
  let ownDoc: AuthorizedEmailRecord | null = null;

  const mergeAndEmit = () => {
    const byId = new Map<string, AuthorizedEmailRecord>();
    if (ownDoc) byId.set(ownDoc.id, ownDoc);
    createdByMe.forEach((item) => byId.set(item.id, item));
    mapAndSort(Array.from(byId.values()));
  };

  const qCreated = query(
    collection(db, COLLECTION_NAME),
    where('createdByUid', '==', currentUser.uid)
  );

  const unsubQuery = onSnapshot(
    qCreated,
    (snapshot) => {
      createdByMe = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AuthorizedEmailRecord, 'id'>)
      }));
      mergeAndEmit();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_NAME);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );

  const unsubOwn = onSnapshot(
    doc(db, COLLECTION_NAME, ownSafeId),
    (snapshot) => {
      if (snapshot.exists()) {
        ownDoc = {
          id: snapshot.id,
          ...(snapshot.data() as Omit<AuthorizedEmailRecord, 'id'>)
        };
      } else {
        ownDoc = null;
      }
      mergeAndEmit();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `${COLLECTION_NAME}/${ownSafeId}`);
      } catch (wrapped: any) {
        onError?.(wrapped);
      }
    }
  );

  return () => {
    unsubQuery();
    unsubOwn();
  };
}

/**
 * Cadastra um novo e-mail Google no aplicativo
 */
export async function cadastrarEmailGoogle(
  emailInput: string,
  nameInput: string,
  roleInput: 'admin' | 'operador' = 'operador'
): Promise<AuthorizedEmailRecord> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
    throw new Error('Sessão Google expirada ou não verificada. Faça login novamente.');
  }

  const email = normalizeGoogleEmail(emailInput);
  if (!email || email.length < 5 || email.length > EMAIL_MAX_LENGTH || !AUTHORIZED_EMAIL_REGEX.test(email)) {
    throw new Error('Informe um endereço de e-mail Google válido (ex: usuario@gmail.com).');
  }

  const fallbackName = email.split('@')[0] || 'Usuário SAGA';
  const name = (nameInput.trim() || fallbackName).slice(0, NAME_MAX_LENGTH);
  const safeId = emailToSafeId(email);
  const creatorEmail = normalizeGoogleEmail(currentUser.email);
  const role: 'admin' | 'operador' = isMasterAdminEmail(creatorEmail) ? roleInput : 'operador';

  const docPath = `${COLLECTION_NAME}/${safeId}`;
  const docRef = doc(db, COLLECTION_NAME, safeId);

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (error: any) {
    const msg = String(error?.message || '');
    if (!/permission/i.test(msg)) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
  }

  if (existingSnap && existingSnap.exists()) {
    throw new Error(`O e-mail "${email}" já está cadastrado no sistema.`);
  }

  const payload = {
    email,
    name,
    role,
    active: true,
    createdByUid: currentUser.uid,
    createdByEmail: creatorEmail,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, payload);
    return {
      id: safeId,
      email,
      name,
      role,
      active: true,
      createdByUid: currentUser.uid,
      createdByEmail: creatorEmail,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

/**
 * Ativa ou desativa um e-mail Google cadastrado
 */
export async function alternarStatusEmailGoogle(emailId: string, email: string, active: boolean): Promise<void> {
  if (isMasterAdminEmail(email) && !active) {
    throw new Error('O administrador principal não pode ser desativado.');
  }
  const docPath = `${COLLECTION_NAME}/${emailId}`;
  try {
    await updateDoc(doc(db, COLLECTION_NAME, emailId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

/**
 * Remove um e-mail Google cadastrado do aplicativo
 */
export async function removerEmailGoogleCadastrado(emailId: string, email: string): Promise<void> {
  if (isMasterAdminEmail(email)) {
    throw new Error('O administrador principal não pode ser removido.');
  }
  const docPath = `${COLLECTION_NAME}/${emailId}`;
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, emailId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
