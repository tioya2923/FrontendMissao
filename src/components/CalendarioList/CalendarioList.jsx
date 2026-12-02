import React, { useEffect, useMemo, useState } from 'react';
import api from '../../api';
import './CalendarioList.css';

const DIAS_SEMANA = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const MESES = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const SEPARADOR_LEITURAS = '\n\nLEITURAS NA ÍNTEGRA\n';
const SEPARADOR_LEITURAS_TOLERANTE = /\n{2}LEITURAS NA [^\r\n]{0,2}NTEGRA\r?\n/i;

function separarLeituras(leituras = '') {
    const encontrado = leituras.includes(SEPARADOR_LEITURAS)
        ? { index: leituras.indexOf(SEPARADOR_LEITURAS), texto: SEPARADOR_LEITURAS }
        : (() => {
            const correspondencia = SEPARADOR_LEITURAS_TOLERANTE.exec(leituras);
            return correspondencia && { index: correspondencia.index, texto: correspondencia[0] };
        })();
    if (!encontrado) return { resumo: leituras.trim(), integra: '' };
    return {
        resumo: leituras.slice(0, encontrado.index).trim(),
        integra: leituras.slice(encontrado.index + encontrado.texto.length).trim()
    };
}

function formatarTextoLeitura(texto) {
    const linhas = texto.split('\n');
    const segmentos = [];
    const iniciosLinha = [];
    let offset = 0;
    for (const linha of linhas) {
        iniciosLinha.push(offset);
        offset += linha.length + 1;
    }

    const adicionar = (inicio, fim, tipo) => {
        const conteudo = texto.slice(inicio, fim).trim();
        if (conteudo) segmentos.push({ texto: conteudo, tipo });
    };
    // "ALELUIA", "EPÍSTOLA", "SEQUÊNCIA" e "CÂNTICO" só contam em maiúsculas: um verso de salmo pode começar por "Aleluia".
    const eInicioSecao = linha => /^(LEITURA(?:\s|$)|EVANGELHO(?:\s|$)|SALMO RESPONSORIAL\b|ACLAMAÇÃO(?:\s|$)|ACLAMACAO(?:\s|$))/i.test(linha.trim())
        || /^(?:ALELUIA|EP[ÍI]STOLA|SEQU[ÊE]NCIA|C[ÂA]NTICO RESPONSORIAL)(?:\s|$)/.test(linha.trim());
    let cursor = 0;
    let linhaAnterior = '';

    for (let i = 0; i < linhas.length; i += 1) {
        const linha = linhas[i];
        const tituloLeitura = /^(LEITURA\s+(?:I{1,3}|IV|V|VI|VII|[1-7]))(?:\s+(.+))?$/i.exec(linha.trim())
            || /^(ALELUIA|ACLAMAÇÃO ANTES DO EVANGELHO|EP[ÍI]STOLA|SEQU[ÊE]NCIA|C[ÂA]NTICO RESPONSORIAL)(?:\s+(.+))?$/.exec(linha.trim());
        if (tituloLeitura) {
            adicionar(cursor, iniciosLinha[i], 'texto');
            segmentos.push({
                texto: linha.trim(),
                tipo: 'leitura-titulo',
                etiqueta: tituloLeitura[1],
                referencia: tituloLeitura[2] || ''
            });
            cursor = iniciosLinha[i] + linha.length;
            linhaAnterior = linha.trim();
            continue;
        }

        if (/^(?:Leitura\s+(?:do|da|de|dos|das)\b|Evangelho de Nosso Senhor\b)/i.test(linha.trim())) {
            adicionar(cursor, iniciosLinha[i], 'texto');
            adicionar(iniciosLinha[i], iniciosLinha[i] + linha.length, 'leitura-fonte');
            cursor = iniciosLinha[i] + linha.length;
            linhaAnterior = linha.trim();
            continue;
        }

        if (/^SALMO RESPONSORIAL\b/i.test(linha.trim())) {
            adicionar(cursor, iniciosLinha[i], 'texto');
            let fimTitulo = i + 1;
            while (fimTitulo < linhas.length && !/^\s*Refr[aã]o:/i.test(linhas[fimTitulo]) && !eInicioSecao(linhas[fimTitulo])) fimTitulo += 1;
            adicionar(iniciosLinha[i], fimTitulo < linhas.length ? iniciosLinha[fimTitulo] : texto.length, 'salmo-titulo');
            cursor = fimTitulo < linhas.length ? iniciosLinha[fimTitulo] : texto.length;

            if (fimTitulo < linhas.length && /^\s*Refr[aã]o:/i.test(linhas[fimTitulo])) {
                let fimRefrao = fimTitulo + 1;
                while (fimRefrao < linhas.length && !eInicioSecao(linhas[fimRefrao])
                    && (!linhas[fimRefrao].trim() || /^\s/.test(linhas[fimRefrao]))) fimRefrao += 1;
                const fim = fimRefrao > fimTitulo + 1
                    ? iniciosLinha[fimRefrao - 1] + linhas[fimRefrao - 1].length
                    : iniciosLinha[fimTitulo] + linhas[fimTitulo].length;
                adicionar(iniciosLinha[fimTitulo], fim, 'salmo-refrao');
                cursor = fim;

                let linhaVerso = fimRefrao;
                let fimSalmo = linhaVerso;
                while (fimSalmo < linhas.length && !eInicioSecao(linhas[fimSalmo])) fimSalmo += 1;
                // Cada salmo tem as suas estrofes (de 2, 3, 4 ou mais linhas, conforme o Lecionário): quando o texto as traz
                // separadas por uma linha em branco, respeita-se essa separação. Só se não houver nenhuma (texto antigo,
                // sem separadores) é que se agrupa de 2 em 2 linhas, como antes.
                const separaEstrofes = linhas.slice(linhaVerso, fimSalmo)
                    .some((l, n, a) => !l.trim() && n > 0 && a[n - 1].trim() && a.slice(n + 1).some(x => x.trim()));
                while (linhaVerso < fimSalmo) {
                    if (!linhas[linhaVerso].trim()) {
                        linhaVerso += 1;
                        continue;
                    }
                    const inicioEstrofe = linhaVerso;
                    let linhasEstrofe = 0;
                    while (linhaVerso < fimSalmo) {
                        if (separaEstrofes && !linhas[linhaVerso].trim()) break;
                        if (linhas[linhaVerso].trim()) linhasEstrofe += 1;
                        linhaVerso += 1;
                        if (!separaEstrofes && linhasEstrofe === 2) break;
                    }
                    let ultimaLinha = linhaVerso - 1;
                    while (ultimaLinha > inicioEstrofe && !linhas[ultimaLinha].trim()) ultimaLinha -= 1;
                    const fimEstrofe = iniciosLinha[ultimaLinha] + linhas[ultimaLinha].length;
                    adicionar(iniciosLinha[inicioEstrofe], fimEstrofe, 'salmo-verso');
                    cursor = fimEstrofe;
                }

                i = linhaVerso - 1;
                linhaAnterior = linhas[i]?.trim() ?? '';
                continue;
            }

            i = fimTitulo - 1;
            linhaAnterior = linhas[i]?.trim() ?? '';
            continue;
        }

        const inicioCitacao = /^[«“"]/.test(linha.trim())
            && /^(LEITURA(?:\s|$)|SALMO(?:\s|$)|EVANGELHO(?:\s|$)|EP[ÍI]STOLA(?:\s|$)|ACLAMAÇÃO(?:\s|$)|ACLAMACAO(?:\s|$))/i.test(linhaAnterior);

        if (inicioCitacao) {
            let fimCitacao = i;
            while (fimCitacao < linhas.length && !/[»”"]/.test(linhas[fimCitacao])) fimCitacao += 1;
            if (fimCitacao < linhas.length) {
                const inicio = iniciosLinha[i];
                const fim = iniciosLinha[fimCitacao] + linhas[fimCitacao].length;
                adicionar(cursor, inicio, 'texto');
                adicionar(inicio, fim, 'citacao');
                cursor = fim;
                i = fimCitacao;
                linhaAnterior = linhas[fimCitacao].trim();
                continue;
            }
        } else if (linha.trim()) {
            linhaAnterior = linha.trim();
        }
    }

    adicionar(cursor, texto.length, 'texto');
    return segmentos.length ? segmentos : [{ texto, tipo: 'texto' }];
}

// Mostra 8 dias de cada vez (começa em hoje) e permite recuar até ao primeiro dia com dados: 1 de janeiro de 2026.
const DIAS_MOSTRADOS = 8;
const ANO_MIN = 2026;
const DATA_MIN = new Date(ANO_MIN, 0, 1);
const ANOS = Array.from({ length: 2100 - ANO_MIN + 1 }, (_, i) => ANO_MIN + i);

// Cores litúrgicas (as mesmas da app)
const COR_MAP = {
    branco: { bg: '#ffffff', claro: true },
    vermelho: { bg: '#c0392b' },
    verde: { bg: '#27ae60' },
    roxo: { bg: '#6c3483' },
    morado: { bg: '#6c3483' },
    rosa: { bg: '#d45f9e' },
    preto: { bg: '#1a1a1a' },
    dourado: { bg: '#c9a84c' },
};
const COR_PADRAO = { bg: '#8a8178' };

// A cor vem no início da descrição ("Verde ou branco – Ofício da féria…", "Verde ou verm. – …").
// Devolve as cores pela ordem em que aparecem no texto, aceitando as abreviaturas "verm." e "br.".
const RAIZES_COR = [
    [/^branc/, 'branco'], [/^br$/, 'branco'],
    [/^vermelh/, 'vermelho'], [/^verm$/, 'vermelho'],
    [/^verd/, 'verde'],
    [/^rox/, 'roxo'], [/^morad/, 'morado'],
    [/^ros/, 'rosa'], [/^pret/, 'preto'], [/^dourad/, 'dourado'],
];

function coresDoDia(descricao) {
    const parte = (descricao || '').split(/[–-]/)[0].toLowerCase();
    const vistas = [];
    for (const palavra of parte.match(/[a-zçãé]+/g) || []) {
        const par = RAIZES_COR.find(([re]) => re.test(palavra));
        const cor = par && COR_MAP[par[1]];
        if (cor && !vistas.some(c => c.bg === cor.bg)) vistas.push(cor);
    }
    return vistas.length ? vistas : [COR_PADRAO];
}

// Fundo do círculo do dia: uma cor lisa ou fatias iguais lado a lado quando há duas ou três cores.
function fundoDoDia(cores) {
    if (cores.length < 2) return cores[0].bg;
    const passo = 100 / cores.length;
    const partes = cores.map((c, i) => `${c.bg} ${i * passo}% ${(i + 1) * passo}%`);
    return `linear-gradient(90deg, ${partes.join(', ')})`;
}

const hojeInicio = () => { const h = new Date(); h.setHours(0, 0, 0, 0); return h; };

// Nunca recua além do início dos dados do calendário.
const naoAntesDoInicio = (data) => (data < DATA_MIN ? DATA_MIN : data);

function paraISO(data) {
    const a = data.getFullYear();
    const m = String(data.getMonth() + 1).padStart(2, '0');
    const d = String(data.getDate()).padStart(2, '0');
    return `${a}-${m}-${d}`;
}

export default function CalendarioList() {
    const [eventos, setEventos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [erro, setErro] = useState(false);
    const [dataBase, setDataBase] = useState(new Date());
    const [mesSelecionado, setMesSelecionado] = useState(dataBase.getMonth());
    const [anoSelecionado, setAnoSelecionado] = useState(dataBase.getFullYear());
    const [diaSelecionado, setDiaSelecionado] = useState(null);

    useEffect(() => {
        api.get('/api/calendario')
            .then(res => setEventos(Array.isArray(res.data) ? res.data : []))
            .catch(() => setErro(true))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        if (!diaSelecionado) return undefined;
        const fecharComEscape = (evento) => {
            if (evento.key === 'Escape') setDiaSelecionado(null);
        };
        window.addEventListener('keydown', fecharComEscape);
        return () => window.removeEventListener('keydown', fecharComEscape);
    }, [diaSelecionado]);

    const irParaMesAno = () => {
        setDataBase(naoAntesDoInicio(new Date(anoSelecionado, mesSelecionado, 1)));
    };

    const irParaHoje = () => {
        const hoje = hojeInicio();
        setDataBase(hoje);
        setMesSelecionado(hoje.getMonth());
        setAnoSelecionado(hoje.getFullYear());
    };

    const mudarSemana = (delta) => {
        const nova = new Date(dataBase);
        nova.setDate(nova.getDate() + delta * DIAS_MOSTRADOS);
        const limitada = naoAntesDoInicio(nova);
        setDataBase(limitada);
        nova.setTime(limitada.getTime());
        setMesSelecionado(nova.getMonth());
        setAnoSelecionado(nova.getFullYear());
    };

    const hojeISO = paraISO(new Date());

    const dias = useMemo(() => {
        const inicio = naoAntesDoInicio(new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate()));
        return Array.from({ length: DIAS_MOSTRADOS }, (_, i) => {
            const d = new Date(inicio);
            d.setDate(inicio.getDate() + i);
            return { numero: d.getDate(), semana: DIAS_SEMANA[d.getDay()], iso: paraISO(d) };
        });
    }, [dataBase]);

    const primeiro = new Date(dias[0].iso + 'T00:00:00');
    const ultimo = new Date(dias[DIAS_MOSTRADOS - 1].iso + 'T00:00:00');
    const rotuloSemana = primeiro.getMonth() === ultimo.getMonth()
        ? `${MESES[primeiro.getMonth()]} ${primeiro.getFullYear()}`
        : `${MESES[primeiro.getMonth()]} – ${MESES[ultimo.getMonth()]} ${ultimo.getFullYear()}`;

    return (
        <div className="calendario">
            <h2 className="calendario-titulo">Calendário Litúrgico</h2>

            <div className="calendario-barra">
                <div className="calendario-seletores">
                    <select aria-label="Mês" value={mesSelecionado} onChange={e => setMesSelecionado(Number(e.target.value))}>
                        {MESES.map((mes, i) => <option key={mes} value={i}>{mes}</option>)}
                    </select>
                    <select aria-label="Ano" value={anoSelecionado} onChange={e => setAnoSelecionado(Number(e.target.value))}>
                        {ANOS.map(ano => <option key={ano} value={ano}>{ano}</option>)}
                    </select>
                    <button onClick={irParaMesAno}>Ir</button>
                </div>
                <div className="calendario-navegacao">
                    <button className="btn-contorno" onClick={() => mudarSemana(-1)} disabled={dias[0].iso <= paraISO(DATA_MIN)}>‹ Anterior</button>
                    <button onClick={irParaHoje}>Hoje</button>
                    <button className="btn-contorno" onClick={() => mudarSemana(1)}>Próximo ›</button>
                </div>
                <div className="calendario-semana">{rotuloSemana}</div>
            </div>

            {loading && <div className="loading">A carregar o calendário…</div>}
            {erro && <div className="erro">Não foi possível carregar o calendário.</div>}
            {!loading && !erro && !dias.some(d => eventos.some(ev => (ev.data || ev.Data || '').slice(0, 10) === d.iso)) && (
                <div className="calendario-sem-dados">Ainda não há dados do calendário litúrgico para estes dias.</div>
            )}

            <div className="calendario-grid">
                {dias.map(dia => {
                    const doDia = eventos.filter(ev => (ev.data || ev.Data || '').slice(0, 10) === dia.iso);
                    const primeiraDesc = doDia[0] ? (doDia[0].descricao || doDia[0]['descrição'] || '') : '';
                    const cores = doDia.length ? coresDoDia(primeiraDesc) : [];
                    const cor = cores[0];
                    const fundoBadge = cor ? fundoDoDia(cores) : 'transparent';
                    const textoClaro = cores.some(c => c.claro);
                    const selecionarDia = () => {
                        if (doDia.length) setDiaSelecionado({ ...dia, eventos: doDia });
                    };
                    return (
                        <article
                            key={dia.iso}
                            className={`calendario-dia${dia.iso === hojeISO ? ' hoje' : ''}${doDia.length ? ' clicavel' : ' vazio'}`}
                            style={cor ? { borderLeftColor: cor.claro ? '#b0aaa2' : cor.bg } : undefined}
                            role={doDia.length ? 'button' : undefined}
                            tabIndex={doDia.length ? 0 : undefined}
                            aria-label={doDia.length ? `Ver leituras de ${dia.semana}, ${dia.numero} de ${MESES[new Date(`${dia.iso}T12:00:00`).getMonth()]} de ${new Date(`${dia.iso}T12:00:00`).getFullYear()}` : undefined}
                            aria-haspopup={doDia.length ? 'dialog' : undefined}
                            onClick={selecionarDia}
                            onKeyDown={evento => {
                                if (doDia.length && (evento.key === 'Enter' || evento.key === ' ')) {
                                    evento.preventDefault();
                                    selecionarDia();
                                }
                            }}
                        >
                            <header className="calendario-dia-topo">
                                <span className="calendario-dia-semana">{dia.semana}</span>
                                <span
                                    className={`calendario-dia-num${cor ? '' : ' sem-cor'}${textoClaro ? ' texto-escuro' : ''}`}
                                    style={{ background: fundoBadge }}
                                >
                                    {dia.numero}
                                </span>
                            </header>
                            {doDia.map((ev, i) => {
                                const descricao = ev.descricao || ev['descrição'];
                                const observacoes = ev.observacoes || ev['observações'];
                                return (
                                    <div className="calendario-evento" key={ev.id ?? i}>
                                        {ev.titulo && <h3>{ev.titulo}</h3>}
                                        {descricao && <p className="descricao">{descricao}</p>}
                                        {!!ev.leituras && (
                                            <p className="meta">{separarLeituras(ev.leituras).resumo}</p>
                                        )}
                                        {observacoes && <p className="meta">{observacoes}</p>}
                                    </div>
                                );
                            })}
                        </article>
                    );
                })}
            </div>

            {diaSelecionado && (
                <div className="calendario-leituras-overlay" onClick={() => setDiaSelecionado(null)}>
                    <section
                        className="calendario-leituras-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="calendario-leituras-titulo"
                        onClick={evento => evento.stopPropagation()}
                    >
                        <header className="calendario-leituras-header">
                            <div>
                                <p className="calendario-leituras-data">
                                    {new Date(`${diaSelecionado.iso}T12:00:00`).toLocaleDateString('pt-PT', {
                                        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
                                    })}
                                </p>
                                <h2 id="calendario-leituras-titulo">Leituras litúrgicas</h2>
                            </div>
                            <button
                                type="button"
                                className="calendario-leituras-fechar"
                                onClick={() => setDiaSelecionado(null)}
                                aria-label="Fechar leituras"
                            >
                                ×
                            </button>
                        </header>
                        <div className="calendario-leituras-conteudo">
                            {diaSelecionado.eventos.map((ev, i) => {
                                const { resumo, integra } = separarLeituras(ev.leituras);
                                const descricao = ev.descricao || ev['descrição'];
                                const observacoes = ev.observacoes || ev['observações'];
                                return (
                                    <article className="calendario-leituras-evento" key={ev.id ?? i}>
                                        {ev.titulo && <h3>{ev.titulo}</h3>}
                                        {descricao && <p className="calendario-leituras-descricao">{descricao}</p>}
                                        {integra
                                            ? <div className="calendario-leituras-texto">
                                                {formatarTextoLeitura(integra).map((segmento, indice) => (
                                                    segmento.tipo === 'leitura-titulo'
                                                        ? <div className="calendario-leituras-titulo" key={indice}>
                                                            <span>{segmento.etiqueta}</span>
                                                            {segmento.referencia && <span>{segmento.referencia}</span>}
                                                        </div>
                                                        : <p
                                                            className={`calendario-leituras-${segmento.tipo}`}
                                                            key={indice}
                                                        >
                                                            {segmento.texto}
                                                        </p>
                                                ))}
                                            </div>
                                            : <p className="calendario-leituras-texto">
                                                {resumo
                                                    ? 'O texto integral desta leitura ainda não está disponível.'
                                                    : 'Não há leituras registadas para este dia.'}
                                            </p>}
                                        {observacoes && <p className="calendario-leituras-descricao">{observacoes}</p>}
                                    </article>
                                );
                            })}
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}
