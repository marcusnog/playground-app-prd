// API Service - Integração com backend em produção
import { config } from '../config'
import endpoints from './apiEndpoints'

const API_BASE_URL = config.apiBaseUrl

export type ApiError = {
	message: string
	status?: number
	code?: string
}

class ApiService {
	private baseUrl: string
	private token: string | null = null

	constructor(baseUrl: string) {
		this.baseUrl = baseUrl
		
		// Log da URL base configurada (sempre visível para debug)
		if (typeof window !== 'undefined') {
			console.log('[API Service] Base URL configurada:', this.baseUrl)
		}
		
		// Carregar token do localStorage se existir
		if (typeof window !== 'undefined') {
			const authData = localStorage.getItem('app.auth.token')
			if (authData) {
				try {
					const parsed = JSON.parse(authData)
					this.token = parsed.token
				} catch { /* noop */ }
			}
		}
	}

	setToken(token: string | null) {
		this.token = token
		if (token && typeof window !== 'undefined') {
			localStorage.setItem('app.auth.token', JSON.stringify({ token }))
		} else if (typeof window !== 'undefined') {
			localStorage.removeItem('app.auth.token')
		}
	}

	getToken() {
		return this.token
	}

	private async request<T>(
		endpoint: string,
		options: RequestInit = {}
	): Promise<T> {
		const url = `${this.baseUrl}${endpoint}`
		
		// Debug: log da URL sendo chamada
		if (typeof window !== 'undefined' && import.meta.env.DEV) {
			console.log('[API] Requisição:', options.method || 'GET', url)
		}
		
		const headers: Record<string, string> = {
			'Content-Type': 'application/json',
			...(options.headers as Record<string, string> || {}),
		}

		// Garantir que o token está carregado
		if (!this.token && typeof window !== 'undefined') {
			const authData = localStorage.getItem('app.auth.token')
			if (authData) {
				try {
					const parsed = JSON.parse(authData)
					this.token = parsed.token
				} catch { /* noop */ }
			}
		}

		const requestToken = this.token
		if (requestToken) {
			headers['Authorization'] = `Bearer ${requestToken}`
		}

		try {
			const response = await fetch(url, {
				...options,
				headers,
			})

			// Debug: log de erros de rede
			if (!response.ok && typeof window !== 'undefined') {
				console.error('[API] Erro na requisição:', {
					url,
					status: response.status,
					statusText: response.statusText
				})
			}

			if (!response.ok) {
				const errorData = await response.json().catch(() => ({
					message: response.statusText || 'Erro na requisição',
				}))
				const msg = String(errorData?.error || errorData?.message || '').toLowerCase()
				const isTokenExpiredOrInvalid = msg.includes('token') && (msg.includes('expirado') || msg.includes('inválido'))
				const shouldRedirectToLogin = response.status === 401 || (response.status === 403 && isTokenExpiredOrInvalid)
				// Ignorar 401 das credenciais do login e respostas atrasadas de uma sessão anterior
				const isCurrentSession = endpoint !== endpoints.auth.login && requestToken === this.token
				if (shouldRedirectToLogin && isCurrentSession && typeof window !== 'undefined') {
					this.setToken(null)
					localStorage.removeItem('app.auth.user')
					window.dispatchEvent(new Event('auth:logout'))
					const isLoginPage = window.location.pathname.endsWith('/login') || window.location.pathname === '/login'
					if (!isLoginPage) {
						const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '') || ''
						window.location.href = base + '/login'
					}
				}
				throw {
					message: errorData.message || errorData.error || 'Erro na requisição',
					status: response.status,
					code: errorData.code,
				} as ApiError
			}

			// Se a resposta estiver vazia, retornar null
			const contentType = response.headers.get('content-type')
			if (!contentType || !contentType.includes('application/json')) {
				return null as T
			}

			return await response.json()
		} catch (error) {
			// Debug: log de erros de conexão
			if (typeof window !== 'undefined') {
				console.error('[API] Erro de conexão:', {
					url,
					error: error instanceof Error ? error.message : String(error),
					baseUrl: this.baseUrl
				})
			}
			
			if (error && typeof error === 'object' && 'message' in error) {
				throw error
			}
			throw {
				message: error instanceof Error ? error.message : 'Erro de conexão',
			} as ApiError
		}
	}

	async get<T>(endpoint: string): Promise<T> {
		return this.request<T>(endpoint, { method: 'GET' })
	}

	async post<T>(endpoint: string, data?: unknown): Promise<T> {
		return this.request<T>(endpoint, {
			method: 'POST',
			body: data ? JSON.stringify(data) : undefined,
		})
	}

	async put<T>(endpoint: string, data?: unknown): Promise<T> {
		return this.request<T>(endpoint, {
			method: 'PUT',
			body: data ? JSON.stringify(data) : undefined,
		})
	}

	async patch<T>(endpoint: string, data?: unknown): Promise<T> {
		return this.request<T>(endpoint, {
			method: 'PATCH',
			body: data ? JSON.stringify(data) : undefined,
		})
	}

	async delete<T>(endpoint: string): Promise<T> {
		return this.request<T>(endpoint, { method: 'DELETE' })
	}
}

export const api = new ApiService(API_BASE_URL)
