import { api, type ApiError } from './api'
import endpoints from './apiEndpoints'
import { config } from '../config'
import type { Usuario } from './mockDb'

export type LoginResponse = {
	token: string
	user: {
		id: string
		username: string
		apelido: string
		permissoes: Usuario['permissoes']
		usaCaixa: boolean
		caixaId?: string
	}
}

/** Traduz a falha de uma chamada de autenticação para uma mensagem que o operador entenda. */
export function mensagemErroAuth(error: unknown): string {
	const { status, message } = (error ?? {}) as Partial<ApiError>
	if (!status) return 'Não foi possível conectar ao servidor. Verifique a internet e tente novamente.'
	if (status === 401) return 'Usuário ou senha inválidos'
	if (status >= 500) return 'Erro no servidor. Tente novamente em instantes.'
	return message || 'Erro ao validar o acesso. Tente novamente.'
}

export type PedidoAutorizacao =
	| { acao: 'cancelar'; lancamentoIds: string[] }
	| { acao: 'desconto'; lancamentoIds: [string]; valorMinimo: number }

/** `autorizacao` é o comprovante a enviar ao backend junto com o pagamento ou cancelamento. */
export type ResultadoSupervisor = { erro: string } | { erro: null; autorizacao?: string }

/**
 * Valida as credenciais de um supervisor.
 * Usa fetch direto para que o 401 do supervisor não deslogue o operador.
 */
async function validarSupervisor(endpoint: string, body: Record<string, unknown>): Promise<ResultadoSupervisor> {
	try {
		const res = await fetch(`${config.apiBaseUrl}${endpoint}`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${api.getToken() ?? ''}`,
			},
			body: JSON.stringify(body),
		})
		const data = await res.json().catch(() => null)
		if (res.ok) return { erro: null, autorizacao: data?.autorizacao }
		return { erro: mensagemErroAuth({ status: res.status, message: data?.error }) }
	} catch (error) {
		console.error('Erro ao validar supervisor:', error)
		return { erro: mensagemErroAuth(error) }
	}
}

export const authService = {
	/** Lança ApiError em caso de falha. */
	async login(username: string, password: string): Promise<LoginResponse> {
		const response = await api.post<LoginResponse>(endpoints.auth.login, { username, password })
		if (!response?.token || !response.user) {
			throw { status: 500, message: 'Resposta de login inválida' } as ApiError
		}
		api.setToken(response.token)
		return response
	},

	// O token é stateless: sair é apenas descartá-lo, sem depender do servidor
	logout() {
		api.setToken(null)
	},

	/** Lança ApiError em caso de falha. */
	async getCurrentUser() {
		return api.get<LoginResponse['user']>(endpoints.auth.me)
	},

	validarAdmin(apelido: string, password: string) {
		return validarSupervisor(endpoints.auth.validarAdmin, { apelido, password })
	},

	validarDesconto(apelido: string, password: string, autorizar: PedidoAutorizacao) {
		return validarSupervisor(endpoints.auth.validarDesconto, { apelido, password, autorizar })
	},
}
