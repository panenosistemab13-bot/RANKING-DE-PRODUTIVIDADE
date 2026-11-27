import React, { useState, useEffect, useMemo } from 'react';
import {
  UserPlus,
  Mail,
  User,
  Shield,
  ShieldCheck,
  Trash2,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Lock,
  Unlock
} from 'lucide-react';
import {
  AuthorizedEmailRecord,
  ouvirEmailsCadastrados,
  cadastrarEmailGoogle,
  alternarStatusEmailGoogle,
  removerEmailGoogleCadastrado,
  isMasterAdminEmail,
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH
} from '../services/authorizedEmails';

interface CadastroPageProps {
  currentUserEmail: string | null;
  onBackToRanking: () => void;
}

export const CadastroPage: React.FC<CadastroPageProps> = ({
  currentUserEmail,
  onBackToRanking
}) => {
  const [records, setRecords] = useState<AuthorizedEmailRecord[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<'operador' | 'admin'>('operador');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isMaster = isMasterAdminEmail(currentUserEmail);

  useEffect(() => {
    setIsLoadingList(true);
    const unsubscribe = ouvirEmailsCadastrados(
      (items) => {
        setRecords(items);
        setIsLoadingList(false);
      },
      (err) => {
        setIsLoadingList(false);
        setFeedback({
          type: 'error',
          text: err?.message || 'Erro ao carregar e-mails cadastrados.'
        });
      }
    );

    return () => unsubscribe();
  }, [currentUserEmail]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.email.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q)
    );
  }, [records, searchTerm]);

  const stats = useMemo(() => {
    const total = records.length;
    const ativos = records.filter((r) => r.active).length;
    const inativos = total - ativos;
    return { total, ativos, inativos };
  }, [records]);

  const handleAddEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!emailInput.trim()) {
      setFeedback({ type: 'error', text: 'Digite o e-mail Google que deseja cadastrar.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await cadastrarEmailGoogle(emailInput, nameInput, roleInput);
      setEmailInput('');
      setNameInput('');
      setRoleInput('operador');
      setFeedback({
        type: 'success',
        text: `E-mail Google "${created.email}" cadastrado com sucesso! Já pode acessar o aplicativo.`
      });
    } catch (err: any) {
      let msg = err?.message || 'Não foi possível cadastrar este e-mail Google.';
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.error) msg = `Permissão negada ou e-mail já registrado (${parsed.error}).`;
      } catch {
        // Mensagem já legível
      }
      setFeedback({ type: 'error', text: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (rec: AuthorizedEmailRecord) => {
    setFeedback(null);
    setBusyRowId(rec.id);
    try {
      await alternarStatusEmailGoogle(rec.id, rec.email, !rec.active);
      setFeedback({
        type: 'success',
        text: !rec.active
          ? `Acesso reativado para "${rec.email}".`
          : `Acesso bloqueado para "${rec.email}".`
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao alterar status.' });
    } finally {
      setBusyRowId(null);
    }
  };

  const handleDelete = async (rec: AuthorizedEmailRecord) => {
    setFeedback(null);
    setBusyRowId(rec.id);
    try {
      await removerEmailGoogleCadastrado(rec.id, rec.email);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        text: `E-mail "${rec.email}" removido do cadastro.`
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Erro ao remover e-mail.' });
    } finally {
      setBusyRowId(null);
    }
  };

  return (
    <section className="w-full flex-1 flex flex-col gap-4 px-3 py-1 overflow-hidden">
      {/* Top Bar da Página Cadastro */}
      <div className="w-full bg-white/90 backdrop-blur-xl border border-white/80 rounded-3xl shadow-xl px-7 py-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-lg shadow-amber-500/25">
            <UserPlus className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-[28px] font-black text-[#0f2444] tracking-tight uppercase leading-none font-heading">
                Cadastro
              </h1>
              <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/50 text-amber-800 text-[11px] font-black uppercase tracking-wider">
                Controle de Acesso Google
              </span>
            </div>
            <p className="text-[13px] font-semibold text-slate-500 mt-1">
              Adicione os e-mails Google autorizados. Somente contas cadastradas e ativas podem fazer login no aplicativo.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Resumo Numérico */}
          <div className="flex items-center gap-2 bg-slate-100/90 border border-slate-200/80 rounded-2xl px-4 py-2">
            <div className="text-center px-2">
              <span className="block text-[10px] font-bold text-slate-400 uppercase">Total</span>
              <span className="text-lg font-black text-[#0f2444] leading-none">{stats.total}</span>
            </div>
            <div className="w-px h-7 bg-slate-200" />
            <div className="text-center px-2">
              <span className="block text-[10px] font-bold text-emerald-600 uppercase">Ativos</span>
              <span className="text-lg font-black text-emerald-700 leading-none">{stats.ativos}</span>
            </div>
            <div className="w-px h-7 bg-slate-200" />
            <div className="text-center px-2">
              <span className="block text-[10px] font-bold text-rose-500 uppercase">Bloqueados</span>
              <span className="text-lg font-black text-rose-600 leading-none">{stats.inativos}</span>
            </div>
          </div>

          <button
            onClick={onBackToRanking}
            className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#0f2444] hover:bg-slate-800 text-white font-black text-xs uppercase tracking-wider shadow-md transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-amber-400" />
            <span>Voltar ao Ranking</span>
          </button>
        </div>
      </div>

      {/* Conteúdo Principal: Formulário à Esquerda + Lista à Direita */}
      <div className="w-full flex-1 grid grid-cols-12 gap-5 min-h-0">
        {/* Coluna Esquerda: Adicionar E-mail Google */}
        <div className="col-span-4 bg-white/92 backdrop-blur-xl border border-white/80 rounded-3xl shadow-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200/80">
              <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" className="w-5 h-5">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-black text-[#0f2444] uppercase tracking-tight font-heading leading-tight">
                  Adicionar E-mail Google
                </h2>
                <p className="text-[11px] text-slate-500 font-semibold">
                  Libere uma nova conta Google para acessar o painel
                </p>
              </div>
            </div>

            <form onSubmit={handleAddEmail} className="mt-5 space-y-4">
              <div>
                <label className="block text-[11px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                  E-mail Google Autorizado *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-amber-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    maxLength={EMAIL_MAX_LENGTH}
                    placeholder="exemplo@gmail.com"
                    required
                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                  Nome do Colaborador / Setor
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={NAME_MAX_LENGTH}
                    placeholder="Ex: Operações 3 Corações"
                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
              </div>

              {isMaster && (
                <div>
                  <label className="block text-[11px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                    Perfil de Acesso
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setRoleInput('operador')}
                      className={`h-10 rounded-xl border text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                        roleInput === 'operador'
                          ? 'bg-[#0f2444] text-white border-[#0f2444] shadow-md'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Operador
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoleInput('admin')}
                      className={`h-10 rounded-xl border text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                        roleInput === 'admin'
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-md'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Administrador
                    </button>
                  </div>
                </div>
              )}

              {feedback && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-start gap-2.5 ${
                    feedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-snug">{feedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-12 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Salvando Cadastro...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>Adicionar E-mail Google</span>
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="mt-5 p-4 rounded-2xl bg-slate-900 text-slate-200 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-black text-amber-400 uppercase tracking-wider text-[11px]">
              <Shield className="w-3.5 h-3.5" />
              <span>Regra de Segurança Ativa</span>
            </div>
            <p className="text-slate-300 leading-relaxed text-[11px]">
              Qualquer tentativa de login com uma Conta Google cujo e-mail não esteja listado e ativo ao lado será bloqueada automaticamente na tela de autenticação.
            </p>
          </div>
        </div>

        {/* Coluna Direita: Lista de E-mails Google Cadastrados */}
        <div className="col-span-8 bg-white/92 backdrop-blur-xl border border-white/80 rounded-3xl shadow-xl p-6 flex flex-col min-h-0">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200/80 shrink-0">
            <div>
              <h2 className="text-lg font-black text-[#0f2444] uppercase tracking-tight font-heading">
                E-mails Google Cadastrados
              </h2>
              <p className="text-[11px] font-semibold text-slate-500">
                Contas autorizadas a entrar no SAGA WMS via Login Google
              </p>
            </div>

            <div className="relative w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar e-mail ou nome..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto mt-3 pr-1 custom-scrollbar">
            {isLoadingList ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 gap-2">
                <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
                <span className="text-xs font-bold uppercase tracking-wider">Carregando cadastros...</span>
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 gap-2 py-12">
                <Mail className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-500">
                  {searchTerm
                    ? 'Nenhum e-mail encontrado para a busca.'
                    : 'Nenhum e-mail Google cadastrado ainda.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredRecords.map((rec) => {
                  const isMasterRow = isMasterAdminEmail(rec.email);
                  const isBusy = busyRowId === rec.id;

                  return (
                    <div
                      key={rec.id}
                      className={`flex items-center justify-between px-4 py-3 rounded-2xl border transition-all ${
                        rec.active
                          ? 'bg-white border-slate-200/90 hover:border-amber-300 shadow-xs'
                          : 'bg-slate-50/90 border-rose-200/70 opacity-80'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
                            isMasterRow
                              ? 'bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md'
                              : rec.active
                              ? 'bg-[#0f2444] text-amber-400'
                              : 'bg-slate-300 text-slate-600'
                          }`}
                        >
                          {rec.email.charAt(0).toUpperCase()}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-black text-[#0f2444] truncate">
                              {rec.name}
                            </span>
                            {isMasterRow ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black uppercase flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3" />
                                Master Admin
                              </span>
                            ) : (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                                  rec.role === 'admin'
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {rec.role === 'admin' ? 'Administrador' : 'Operador'}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-semibold text-slate-500 truncate block">
                            {rec.email}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                            rec.active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {rec.active ? 'Acesso Liberado' : 'Bloqueado'}
                        </span>

                        {isMasterRow ? (
                          <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-[10px] font-black uppercase">
                            Protegido
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(rec)}
                              title={rec.active ? 'Bloquear acesso deste e-mail' : 'Liberar acesso deste e-mail'}
                              className={`px-3 py-1.5 rounded-xl border text-[11px] font-black uppercase flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                                rec.active
                                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {rec.active ? (
                                <>
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>Bloquear</span>
                                </>
                              ) : (
                                <>
                                  <Unlock className="w-3.5 h-3.5" />
                                  <span>Liberar</span>
                                </>
                              )}
                            </button>

                            {confirmDeleteId === rec.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDelete(rec)}
                                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black uppercase cursor-pointer"
                                >
                                  {isBusy ? 'Removendo...' : 'Confirmar'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold uppercase cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(rec.id)}
                                title="Remover e-mail cadastrado"
                                className="p-2 rounded-xl bg-rose-50 hover:bg-rose-500 text-rose-600 hover:text-white border border-rose-200 transition-all cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
