import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { calcularValorExibidoLancamento, resolverNomesCriancas } from '../services/utils'
import { brinquedosService, lancamentosService, parametrosService } from '../services/entitiesService'
import type { Brinquedo as BrinquedoType, Lancamento, Parametros as ParametrosType } from '../services/entitiesService'
import { authService } from '../services/authService'

function formatarTempo(minutos: number): string {
	const h = Math.floor(minutos / 60)
	const m = minutos % 60
	if (h === 0) return `${m}min`
	if (m === 0) return `${h}h`
	return `${h}h ${m}min`
}

export default function Acompanhamento() {
	const navigate = useNavigate()
	const [tick, setTick] = useState(0)
	const [filtroStatus, setFiltroStatus] = useState<'abertos' | 'encerrados'>('abertos')
	const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
	const [lancamentos, setLancamentos] = useState<Lancamento[]>([])
	const [parametros, setParametros] = useState<ParametrosType | null>(null)
	const [brinquedos, setBrinquedos] = useState<BrinquedoType[]>([])
	const [loading, setLoading] = useState(true)
	const [mostrarMensagemPersonalizada, setMostrarMensagemPersonalizada] = useState(false)
	const [mensagemPersonalizada, setMensagemPersonalizada] = useState('')
	const [numeroWhatsapp, setNumeroWhatsapp] = useState<string>('')
	const [mostrarModalCancelamentoMultiplo, setMostrarModalCancelamentoMultiplo] = useState(false)
	const [adminApelidoCancelamento, setAdminApelidoCancelamento] = useState('')
	const [adminSenhaCancelamento, setAdminSenhaCancelamento] = useState('')
	const [erroCancelamentoMultiplo, setErroCancelamentoMultiplo] = useState('')
	const [cancelando, setCancelando] = useState(false)
	const hoje = new Date().toLocaleDateString('sv')
	const [filtroDataInicio, setFiltroDataInicio] = useState(hoje)
	const [filtroDataFim, setFiltroDataFim] = useState(hoje)
	const [filtroNome, setFiltroNome] = useState('')

	function isPagamentoDiretoNoLancamento(lancamento: Lancamento) {
		return lancamento.quantidade != null || lancamento.nomeCrianca === 'Quantidade'
	}

	const lancamentosFiltrados = useMemo(() => {
		let lista: Lancamento[]
		if (filtroStatus === 'abertos') {
			lista = lancamentos.filter((l) => l.status === 'aberto' && !isPagamentoDiretoNoLancamento(l))
			const now = Date.now()
			lista = [...lista].sort((a, b) => {
				const decA = Math.floor((now - new Date(a.dataHora).getTime()) / 60000)
				const decB = Math.floor((now - new Date(b.dataHora).getTime()) / 60000)
				const alvoA = a.tempoSolicitadoMin ?? Infinity
				const alvoB = b.tempoSolicitadoMin ?? Infinity
				const restanteA = isFinite(alvoA) ? Math.max(0, alvoA - decA) : Infinity
				const restanteB = isFinite(alvoB) ? Math.max(0, alvoB - decB) : Infinity
				return restanteA - restanteB
			})
		} else {
			lista = lancamentos.filter(
				(l) =>
					l.status === 'pago' ||
					l.status === 'cancelado' ||
					(l.status === 'aberto' && isPagamentoDiretoNoLancamento(l))
			)
			if (filtroDataInicio) {
				lista = lista.filter((l) => new Date(l.dataHora).toLocaleDateString('sv') >= filtroDataInicio)
			}
			if (filtroDataFim) {
				lista = lista.filter((l) => new Date(l.dataHora).toLocaleDateString('sv') <= filtroDataFim)
			}
			lista = [...lista].sort((a, b) => {
				const dataA = new Date((a as { updatedAt?: string }).updatedAt ?? a.dataHora).getTime()
				const dataB = new Date((b as { updatedAt?: string }).updatedAt ?? b.dataHora).getTime()
				return dataB - dataA
			})
		}
		if (filtroNome.trim()) {
			const termo = filtroNome.trim().toLowerCase()
			lista = lista.filter(
				(l) =>
					l.nomeCrianca?.toLowerCase().includes(termo) ||
					l.nomeResponsavel?.toLowerCase().includes(termo)
			)
		}
		return lista
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tick, filtroStatus, lancamentos, filtroDataInicio, filtroDataFim, filtroNome])

	const resumoEncerrados = useMemo(() => {
		const pagos = lancamentosFiltrados.filter((l) => l.status === 'pago')
		const cancelados = lancamentosFiltrados.filter((l) => l.status === 'cancelado')
		return {
			total: lancamentosFiltrados.length,
			pagos: pagos.length,
			cancelados: cancelados.length,
			totalPago: pagos.reduce((acc, l) => acc + (l.valorCalculado || 0), 0),
		}
	}, [lancamentosFiltrados])

	useEffect(() => {
		async function loadData() {
			try {
				setLoading(true)
				const [lancamentosData, parametrosData, brinquedosData] = await Promise.all([
					lancamentosService.list(),
					parametrosService.get(),
					brinquedosService.list(),
				])
				setLancamentos(lancamentosData)
				setParametros(parametrosData)
				setBrinquedos(brinquedosData)
			} catch (error) {
				console.error('Erro ao carregar dados:', error)
			} finally {
				setLoading(false)
			}
		}

		loadData()

		const tRefresh = setInterval(loadData, 1000 * 30)
		const tTick = setInterval(() => setTick((x) => x + 1), 1000 * 10)
		return () => {
			clearInterval(tRefresh)
			clearInterval(tTick)
		}
	}, [])

	useEffect(() => { setSelecionados(new Set()) }, [filtroStatus])

	function minutosDecorridos(iso: string) {
		const ms = Date.now() - new Date(iso).getTime()
		return Math.max(0, Math.floor(ms / 60000))
	}

	function formatarHora(iso: string) {
		return new Date(iso).toLocaleTimeString('pt-BR', {
			hour: '2-digit',
			minute: '2-digit',
		})
	}

	function formatarData(iso: string) {
		return new Date(iso).toLocaleDateString('pt-BR')
	}

	function abrirWhatsapp(numero: string, texto: string) {
		const url = `https://wa.me/${encodeURIComponent(numero)}?text=${encodeURIComponent(texto)}`
		window.open(url, '_blank')
	}

	function abrirWhatsappComPersonalizacao(numero: string, textoPadrao: string) {
		setNumeroWhatsapp(numero)
		setMensagemPersonalizada(textoPadrao)
		setMostrarMensagemPersonalizada(true)
	}

	function enviarMensagemPersonalizada() {
		if (!numeroWhatsapp) return
		const mensagem = mensagemPersonalizada.trim() || 'Ola!'
		abrirWhatsapp(numeroWhatsapp, mensagem)
		setMostrarMensagemPersonalizada(false)
		setMensagemPersonalizada('')
		setNumeroWhatsapp('')
	}


	async function confirmarCancelamentoMultiplo() {
		if (!adminApelidoCancelamento.trim() || !adminSenhaCancelamento) {
			setErroCancelamentoMultiplo('Apelido e senha são obrigatórios')
			return
		}
		const ids = [...selecionados]
		const resultado = await authService.validarDesconto(adminApelidoCancelamento.trim(), adminSenhaCancelamento, {
			acao: 'cancelar',
			lancamentoIds: ids,
		})
		if (resultado.erro !== null) {
			setErroCancelamentoMultiplo(resultado.erro)
			return
		}
		setMostrarModalCancelamentoMultiplo(false)
		try {
			setCancelando(true)
			await Promise.all(ids.map(id => lancamentosService.cancelar(id, resultado.autorizacao)))
			setSelecionados(new Set())
			const lancamentosData = await lancamentosService.list()
			setLancamentos(lancamentosData)
		} catch (error) {
			console.error('Erro ao cancelar lançamentos:', error)
			alert((error as { message?: string })?.message || 'Erro ao cancelar. Tente novamente.')
		} finally {
			setCancelando(false)
		}
	}

	if (loading) {
		return (
			<div className="container wide">
				<h2>Acompanhamento</h2>
				<div className="card">
					<div>Carregando...</div>
				</div>
			</div>
		)
	}

	return (
		<div className="container wide">
			<div className="acompanhamento-topbar">
				<div>
					<h2 style={{ marginBottom: 6 }}>Acompanhamento</h2>
					<div className="subtitle">
						{filtroStatus === 'abertos'
							? `${lancamentosFiltrados.length} em andamento`
							: `${lancamentosFiltrados.length} encerrados ou com pagamento direto no periodo selecionado`}
					</div>
				</div>

				<div className="acompanhamento-toggle">
					<button
						className={`btn icon ${filtroStatus === 'abertos' ? 'primary' : ''}`}
						onClick={() => { setFiltroStatus('abertos'); setFiltroNome('') }}
					>
						Em Andamento
					</button>
					<button
						className={`btn icon ${filtroStatus === 'encerrados' ? 'primary' : ''}`}
						onClick={() => { setFiltroStatus('encerrados'); setFiltroNome('') }}
					>
						Encerrados
					</button>
				</div>
			</div>

			{filtroStatus === 'abertos' && (
				<div style={{ marginBottom: 12 }}>
					<input
						type="text"
						className="input"
						placeholder="Buscar por nome da crianca ou responsavel..."
						value={filtroNome}
						onChange={(e) => setFiltroNome(e.target.value)}
						style={{ maxWidth: 400 }}
					/>
				</div>
			)}

			{filtroStatus === 'encerrados' && (
				<>
					<div className="card acompanhamento-filtros-card">
						<div className="acompanhamento-filtros-head">
							<div>
								<div className="acompanhamento-eyebrow">Consulta de encerramentos</div>
								<div className="subtitle">Filtre pagamentos, cancelamentos e pendencias de pagamento direto por data para localizar atendimentos com mais rapidez.</div>
							</div>
							<button
								className="btn"
								type="button"
								onClick={() => {
									setFiltroDataInicio(hoje)
									setFiltroDataFim(hoje)
								}}
							>
								Hoje
							</button>
						</div>

						<div className="acompanhamento-filtros-grid">
							<label className="field">
								<span>Data inicial</span>
								<input
									type="date"
									className="input"
									value={filtroDataInicio}
									onChange={(e) => setFiltroDataInicio(e.target.value)}
								/>
							</label>
							<label className="field">
								<span>Data final</span>
								<input
									type="date"
									className="input"
									value={filtroDataFim}
									onChange={(e) => setFiltroDataFim(e.target.value)}
								/>
							</label>
							<label className="field">
								<span>Nome</span>
								<input
									type="text"
									className="input"
									placeholder="Crianca ou responsavel..."
									value={filtroNome}
									onChange={(e) => setFiltroNome(e.target.value)}
								/>
							</label>
						</div>
					</div>

					<div className="acompanhamento-metricas">
						<div className="card acompanhamento-metrica">
							<span className="acompanhamento-metrica-label">Registros</span>
							<strong>{resumoEncerrados.total}</strong>
						</div>
						<div className="card acompanhamento-metrica">
							<span className="acompanhamento-metrica-label">Pagos</span>
							<strong>{resumoEncerrados.pagos}</strong>
						</div>
						<div className="card acompanhamento-metrica">
							<span className="acompanhamento-metrica-label">Cancelados</span>
							<strong>{resumoEncerrados.cancelados}</strong>
						</div>
						<div className="card acompanhamento-metrica">
							<span className="acompanhamento-metrica-label">Valor recebido</span>
							<strong>R$ {resumoEncerrados.totalPago.toFixed(2)}</strong>
						</div>
					</div>
				</>
			)}

			{filtroStatus === 'abertos' && selecionados.size >= 2 && (
				<div style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
					<button
						className="btn primary icon"
						onClick={() => {
							const ids = [...selecionados].join(',')
							navigate(`/pagamento-multiplo?ids=${ids}`)
						}}
					>
						Pagar {selecionados.size} tickets selecionados
					</button>
					<button
						className="btn danger icon"
						disabled={cancelando}
						onClick={() => {
							setAdminApelidoCancelamento('')
							setAdminSenhaCancelamento('')
							setErroCancelamentoMultiplo('')
							setMostrarModalCancelamentoMultiplo(true)
						}}
					>
						Cancelar {selecionados.size} selecionados
					</button>
					<span className="help">
						Total estimado: R$ {lancamentosFiltrados
							.filter(l => selecionados.has(l.id))
							.reduce((s, l) => s + (l.valorCalculado ?? 0), 0)
							.toFixed(2)}
					</span>
				</div>
			)}

			{filtroStatus === 'encerrados' && lancamentosFiltrados.length === 0 ? (
				<div className="card acompanhamento-empty-state">
					<div className="acompanhamento-empty-icon">[ ]</div>
					<h3>Nenhum registro encontrado</h3>
					<p>
						Nao ha registros pagos, cancelados ou pendentes de pagamento direto entre {formatarData(`${filtroDataInicio}T00:00:00`)} e {formatarData(`${filtroDataFim}T00:00:00`)}.
					</p>
					<p className="subtitle">Ajuste o periodo ou use o filtro de hoje para consultar outro intervalo.</p>
				</div>
			) : (
			<div className={`card table-wrap ${filtroStatus === 'encerrados' ? 'acompanhamento-table-card' : ''}`}>
					<table className="table">
						<thead>
							<tr>
								{filtroStatus === 'abertos' && (
									<th style={{ width: 40 }}>
										<input
											type="checkbox"
											checked={lancamentosFiltrados.length > 0 && lancamentosFiltrados.every(l => selecionados.has(l.id))}
											ref={(el) => { if (el) el.indeterminate = lancamentosFiltrados.some(l => selecionados.has(l.id)) && !lancamentosFiltrados.every(l => selecionados.has(l.id)) }}
											onChange={(e) => {
												if (e.target.checked) {
													setSelecionados(new Set(lancamentosFiltrados.map(l => l.id)))
												} else {
													setSelecionados(new Set())
												}
											}}
										/>
									</th>
								)}
								<th>Crianca</th>
								<th>Responsavel</th>
								<th>Brinquedo</th>
								<th>Hora inicial</th>
								<th>Hora final</th>
								<th>Tempo</th>
								<th>Valor</th>
								<th>Status</th>
								<th style={{ width: 400 }}>Acoes</th>
							</tr>
						</thead>
						<tbody>
							{lancamentosFiltrados.map((l) => {
								const dec = minutosDecorridos(l.dataHora)
								const alvo = l.tempoSolicitadoMin ?? Infinity
								const restante = isFinite(alvo) ? Math.max(0, alvo - dec) : Infinity
								const isPagamentoDireto = isPagamentoDiretoNoLancamento(l)
								const brinquedo = l.brinquedoId ? brinquedos.find((b) => b.id === l.brinquedoId) : undefined
								const valor = calcularValorExibidoLancamento(
									l,
									parametros as ParametrosType | null,
									brinquedo as BrinquedoType | undefined
								)
								const alerta = isFinite(restante) && restante <= 5
								const updatedAt = (l as { updatedAt?: string }).updatedAt
								const dataHoraFinal = l.status === 'aberto' ? undefined : updatedAt

								return (
									<tr key={l.id} className={alerta ? 'highlight' : undefined}>
										{filtroStatus === 'abertos' && (
											<td>
												<input
													type="checkbox"
													checked={selecionados.has(l.id)}
													onChange={(e) => {
														setSelecionados(prev => {
															const next = new Set(prev)
															if (e.target.checked) next.add(l.id)
															else next.delete(l.id)
															return next
														})
													}}
												/>
											</td>
										)}
										<td>
											<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
												{alerta && (
													<span title="Tempo acabando - requer atencao" style={{ color: '#e74c3c', fontSize: '1.2em' }}>!</span>
												)}
												{resolverNomesCriancas(l)}
											</div>
										</td>
										<td>{l.nomeResponsavel}</td>
										<td>{brinquedo?.nome ?? '-'}</td>
										<td>
											<div className="acompanhamento-hora">
											<strong>{formatarHora(l.dataHora)}</strong>
											<span>{formatarData(l.dataHora)}</span>
										</div>
										</td>
										<td>
											{dataHoraFinal ? (
												<div className="acompanhamento-hora">
													<strong>{formatarHora(dataHoraFinal)}</strong>
													<span>{formatarData(dataHoraFinal)}</span>
												</div>
											) : '-'}
										</td>
										<td
											title={
												(l as { tempoInicialMin?: number | null; tempoAdicionalMin?: number | null }).tempoInicialMin != null &&
												(l as { tempoAdicionalMin?: number | null }).tempoAdicionalMin != null &&
												(l as { tempoAdicionalMin: number }).tempoAdicionalMin > 0
													? `${formatarTempo((l as { tempoInicialMin: number }).tempoInicialMin)} + ${formatarTempo((l as { tempoAdicionalMin: number }).tempoAdicionalMin)} adicional`
													: undefined
											}
										>
											{filtroStatus === 'abertos'
												? (isFinite(restante) ? `${formatarTempo(dec)} / falta ${formatarTempo(restante)}` : `${formatarTempo(dec)} (livre)`)
												: formatarTempo(dec)}
										</td>
										<td>R$ {valor.toFixed(2)}</td>
										<td>
											<span className={`badge ${l.status === 'pago' ? 'on' : l.status === 'cancelado' ? 'off' : ''}`}>
												{l.status === 'pago'
													? 'Pago'
													: l.status === 'cancelado'
														? 'Cancelado'
														: isPagamentoDireto && filtroStatus === 'encerrados'
															? 'A pagar'
															: 'Aberto'}
											</span>
										</td>
										<td className="row acompanhamento-acoes">
											{filtroStatus === 'abertos' ? (
												<>
													<button className="btn icon" onClick={() => abrirWhatsappComPersonalizacao(l.whatsappResponsavel, 'Por favor, compareca ao local.')} disabled={!l.whatsappResponsavel}>Chamar</button>
													{alerta && l.whatsappResponsavel && (
														<button className="btn warning icon" onClick={() => abrirWhatsappComPersonalizacao(l.whatsappResponsavel, 'O tempo solicitado esta acabando.')}>Avisar</button>
													)}
													<Link to={`/recibo/lancamento/${l.id}`}>
														<button className="btn icon">Cupom</button>
													</Link>
													<Link to={`/pagamento/${l.id}`}>
														<button className="btn primary icon">Pagamento</button>
													</Link>
												</>
											) : (
												<>
													<button className="btn icon" onClick={() => abrirWhatsappComPersonalizacao(l.whatsappResponsavel, 'Ola! Mensagem sobre seu atendimento no Parque Infantil.')} disabled={!l.whatsappResponsavel}>
														Contato
													</button>
													<Link to={`/recibo/lancamento/${l.id}`}>
														<button className="btn icon">Reimprimir Cupom</button>
													</Link>
													{l.status === 'pago' && (
														<Link to={`/recibo/pagamento/${l.id}`}>
															<button className="btn icon">Reimprimir Recibo</button>
														</Link>
													)}
													{l.status === 'aberto' && isPagamentoDireto && (
														<Link to={`/pagamento/${l.id}`}>
															<button className="btn primary icon">Pagamento</button>
														</Link>
													)}
												</>
											)}
										</td>
									</tr>
								)
							})}
						</tbody>
					</table>
				</div>
			)}

			{mostrarModalCancelamentoMultiplo && (
				<div
					style={{
						position: 'fixed',
						top: 0,
						left: 0,
						right: 0,
						bottom: 0,
						background: 'rgba(0, 0, 0, 0.5)',
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center',
						zIndex: 1000,
					}}
					onClick={() => setMostrarModalCancelamentoMultiplo(false)}
				>
					<div className="card" style={{ maxWidth: 420, width: '90%', margin: 20 }} onClick={(e) => e.stopPropagation()}>
						<h3>Cancelar {selecionados.size} lançamentos</h3>
						<p className="subtitle" style={{ marginBottom: 16 }}>
							Esta ação cancelará todos os {selecionados.size} lançamentos selecionados. É necessária autorização de supervisor.
						</p>
						<div className="form">
							<label className="field">
								<span>Apelido do supervisor</span>
								<input
									type="text"
									className="input"
									value={adminApelidoCancelamento}
									onChange={(e) => setAdminApelidoCancelamento(e.target.value)}
									autoFocus
								/>
							</label>
							<label className="field">
								<span>Senha</span>
								<input
									type="password"
									className="input"
									value={adminSenhaCancelamento}
									onChange={(e) => setAdminSenhaCancelamento(e.target.value)}
									onKeyDown={(e) => { if (e.key === 'Enter') confirmarCancelamentoMultiplo() }}
								/>
							</label>
							{erroCancelamentoMultiplo && (
								<div className="help" style={{ color: 'var(--color-danger, #e74c3c)' }}>{erroCancelamentoMultiplo}</div>
							)}
							<div className="actions">
								<button className="btn" onClick={() => setMostrarModalCancelamentoMultiplo(false)}>
									Voltar
								</button>
								<button className="btn danger" onClick={confirmarCancelamentoMultiplo}>
									Confirmar cancelamento
								</button>
							</div>
						</div>
					</div>
				</div>
			)}

			{mostrarMensagemPersonalizada && (
				<div
					style={{
						position: 'fixed',
						top: 0,
						left: 0,
						right: 0,
						bottom: 0,
						background: 'rgba(0, 0, 0, 0.5)',
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center',
						zIndex: 1000,
					}}
					onClick={() => setMostrarMensagemPersonalizada(false)}
				>
					<div className="card" style={{ maxWidth: 500, width: '90%', margin: 20 }} onClick={(e) => e.stopPropagation()}>
						<h3>Personalizar Mensagem WhatsApp</h3>
						<div className="form">
							<label className="field">
								<span>Mensagem</span>
								<textarea
									className="input"
									value={mensagemPersonalizada}
									onChange={(e) => setMensagemPersonalizada(e.target.value)}
									placeholder="Digite sua mensagem personalizada..."
									rows={5}
									style={{ resize: 'vertical' }}
									autoFocus
								/>
								<span className="help">Personalize a mensagem antes de enviar</span>
							</label>
							<div className="actions">
								<button className="btn" onClick={() => setMostrarMensagemPersonalizada(false)}>
									Cancelar
								</button>
								<button className="btn primary" onClick={enviarMensagemPersonalizada} disabled={!mensagemPersonalizada.trim()}>
									Enviar WhatsApp
								</button>
							</div>
						</div>
					</div>
				</div>
			)}
		</div>
	)
}
