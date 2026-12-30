/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { authService, type LoginResponse } from '../services/authService'
import { api, type ApiError } from '../services/api'

type User = {
	id: string
	username: string
	apelido: string
	permissoes: LoginResponse['user']['permissoes']
	usaCaixa: boolean
	caixaId?: string
}

type AuthContextValue = {
	user: User | null
	isAuthenticated: boolean
	/** Lança ApiError em caso de falha. */
	login: (username: string, password: string) => Promise<void>
	logout: () => void
	loading: boolean
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

const AUTH_STORAGE_KEY = 'app.auth.user'

export function AuthProvider({ children }: { children: React.ReactNode }) {
	const [user, setUser] = useState<User | null>(null)
	const [loading, setLoading] = useState(true)

	useEffect(() => {
		async function loadUser() {
			// Sem token não há sessão a restaurar: mostrar o login sem esperar o servidor
			if (!api.getToken()) {
				localStorage.removeItem(AUTH_STORAGE_KEY)
				setLoading(false)
				return
			}

			try {
				const currentUser = await authService.getCurrentUser()
				setUser(currentUser)
				localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(currentUser))
			} catch (error) {
				console.error('Erro ao carregar usuário:', error)
				const { status } = error as Partial<ApiError>
				if (status === 401 || status === 404) {
					// Sessão recusada ou usuário excluído
					authService.logout()
					localStorage.removeItem(AUTH_STORAGE_KEY)
					return
				}
				// Falha temporária do servidor: manter a sessão salva
				try {
					const raw = localStorage.getItem(AUTH_STORAGE_KEY)
					if (raw) setUser(JSON.parse(raw))
				} catch { /* noop */ }
			} finally {
				setLoading(false)
			}
		}

		loadUser()

		// Ouvir evento de logout para limpar estado
		const handleLogout = () => {
			setUser(null)
			localStorage.removeItem(AUTH_STORAGE_KEY)
		}
		window.addEventListener('auth:logout', handleLogout)
		
		return () => {
			window.removeEventListener('auth:logout', handleLogout)
		}
	}, [])

	const login = useCallback(async (username: string, password: string) => {
		const { user: nextUser } = await authService.login(username, password)
		setUser(nextUser)
		localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextUser))
	}, [])

	const logout = useCallback(() => {
		authService.logout()
		localStorage.removeItem(AUTH_STORAGE_KEY)
		setUser(null)
	}, [])

	const value = useMemo<AuthContextValue>(() => ({
		user,
		isAuthenticated: !!user,
		login,
		logout,
		loading,
	}), [login, logout, user, loading])

	return (
		<AuthContext.Provider value={value}>
			{children}
		</AuthContext.Provider>
	)
}

export function useAuth() {
	const ctx = useContext(AuthContext)
	if (!ctx) throw new Error('useAuth must be used within AuthProvider')
	return ctx
}


