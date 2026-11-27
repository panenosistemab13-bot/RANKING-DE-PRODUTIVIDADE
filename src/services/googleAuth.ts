import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import {
  normalizeGoogleEmail,
  verificarEmailGoogleAutorizado
} from './authorizedEmails';

let cachedAccessToken: string | null = sessionStorage.getItem('saga_oauth_access_token');

/**
 * Inicializa o listener oficial de autenticação Google via Firebase Auth
 * e valida se o e-mail Google está cadastrado na coleção authorized_emails.
 */
export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (reason?: string) => void
) => {
  const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
    if (!firebaseUser || !firebaseUser.email) {
      cachedAccessToken = null;
      sessionStorage.removeItem('saga_oauth_access_token');
      localStorage.removeItem('saga_logged_user_email');
      localStorage.removeItem('saga_logged_user_name');
      onAuthFailure?.();
      return;
    }

    const email = normalizeGoogleEmail(firebaseUser.email);

    if (!firebaseUser.emailVerified) {
      await signOut(auth).catch(() => {});
      cachedAccessToken = null;
      sessionStorage.removeItem('saga_oauth_access_token');
      localStorage.removeItem('saga_logged_user_email');
      localStorage.removeItem('saga_logged_user_name');
      onAuthFailure?.(`A conta Google "${email}" não possui e-mail verificado.`);
      return;
    }

    try {
      const { authorized } = await verificarEmailGoogleAutorizado(email);
      if (!authorized) {
        await signOut(auth).catch(() => {});
        cachedAccessToken = null;
        sessionStorage.removeItem('saga_oauth_access_token');
        localStorage.removeItem('saga_logged_user_email');
        localStorage.removeItem('saga_logged_user_name');
        onAuthFailure?.(
          `Acesso negado: o e-mail Google "${email}" não está cadastrado no sistema. Solicite o cadastro na página Cadastro.`
        );
        return;
      }

      const token = cachedAccessToken || sessionStorage.getItem('saga_oauth_access_token') || (await firebaseUser.getIdToken());
      cachedAccessToken = token;
      sessionStorage.setItem('saga_oauth_access_token', token);
      localStorage.setItem('saga_logged_user_email', email);
      if (firebaseUser.displayName) {
        localStorage.setItem('saga_logged_user_name', firebaseUser.displayName);
      }

      onAuthSuccess?.(firebaseUser, token);
    } catch (err: any) {
      console.error('[Auth] Erro ao verificar cadastro do e-mail Google:', err);
      await signOut(auth).catch(() => {});
      cachedAccessToken = null;
      sessionStorage.removeItem('saga_oauth_access_token');
      localStorage.removeItem('saga_logged_user_email');
      localStorage.removeItem('saga_logged_user_name');
      onAuthFailure?.('Não foi possível validar seu cadastro no momento. Tente novamente.');
    }
  });

  return unsubscribe;
};

/**
 * Realiza login com Conta Google via Firebase Auth Popup
 * e bloqueia o acesso caso o e-mail não esteja cadastrado no app.
 */
export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const firebaseUser = result.user;

    if (!firebaseUser || !firebaseUser.email) {
      await signOut(auth).catch(() => {});
      throw new Error('Não foi possível identificar o e-mail da conta Google selecionada.');
    }

    const email = normalizeGoogleEmail(firebaseUser.email);

    if (!firebaseUser.emailVerified) {
      await signOut(auth).catch(() => {});
      throw new Error(`O e-mail Google "${email}" precisa estar verificado para acessar.`);
    }

    const { authorized } = await verificarEmailGoogleAutorizado(email);
    if (!authorized) {
      await signOut(auth).catch(() => {});
      cachedAccessToken = null;
      sessionStorage.removeItem('saga_oauth_access_token');
      localStorage.removeItem('saga_logged_user_email');
      localStorage.removeItem('saga_logged_user_name');
      throw new Error(
        `Acesso bloqueado: o e-mail Google "${email}" não está cadastrado no aplicativo. Peça a um usuário autorizado para adicioná-lo na página Cadastro.`
      );
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const token = credential?.accessToken || (await firebaseUser.getIdToken());
    cachedAccessToken = token;
    sessionStorage.setItem('saga_oauth_access_token', token);
    localStorage.setItem('saga_logged_user_email', email);
    if (firebaseUser.displayName) {
      localStorage.setItem('saga_logged_user_name', firebaseUser.displayName);
    }

    return { user: firebaseUser, accessToken: token };
  } catch (error: any) {
    const code = error?.code || '';
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Janela de login do Google foi fechada antes da conclusão.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('O pop-up de login do Google foi bloqueado pelo navegador. Libere os pop-ups e tente novamente.');
    }
    if (code === 'auth/cancelled-popup-request') {
      throw new Error('Solicitação de login cancelada. Tente novamente.');
    }
    throw error;
  }
};

/**
 * Obtém o token de acesso em cache
 */
export const getAccessToken = async (): Promise<string | null> => {
  if (cachedAccessToken) return cachedAccessToken;
  const fromSession = sessionStorage.getItem('saga_oauth_access_token');
  if (fromSession) {
    cachedAccessToken = fromSession;
    return fromSession;
  }
  if (auth.currentUser) {
    const idToken = await auth.currentUser.getIdToken();
    return idToken;
  }
  return null;
};

/**
 * Define o token de acesso manualmente
 */
export const setAccessToken = (token: string | null) => {
  cachedAccessToken = token;
  if (token) {
    sessionStorage.setItem('saga_oauth_access_token', token);
  } else {
    sessionStorage.removeItem('saga_oauth_access_token');
  }
};

/**
 * Realiza o logout (Sign out)
 */
export const logoutGoogle = async () => {
  cachedAccessToken = null;
  sessionStorage.removeItem('saga_oauth_access_token');
  localStorage.removeItem('saga_logged_user_email');
  localStorage.removeItem('saga_logged_user_name');
  await signOut(auth);
};

/**
 * Aliases de compatibilidade para o Gmail Send e outros componentes
 */
export const googleSignOut = logoutGoogle;
export const initGoogleAuth = initAuth;
