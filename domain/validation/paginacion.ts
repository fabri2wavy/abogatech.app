export const CLIENTES_POR_PAGINA = 25;

export function normalizarBusqueda(valor: string) {
  return valor.normalize('NFKC').replace(/[^\p{L}\p{N}\s@+.-]/gu, ' ').trim().slice(0, 120);
}

export function rangoPagina(pagina: number, tamanio = CLIENTES_POR_PAGINA) {
  if (!Number.isSafeInteger(pagina) || pagina < 1 || !Number.isSafeInteger(tamanio) || tamanio < 1 || tamanio > 100) {
    throw new Error('La página solicitada no es válida.');
  }
  return { desde: (pagina - 1) * tamanio, hasta: pagina * tamanio - 1 };
}
