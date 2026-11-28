/**
 * Listas grandes (clientes, visitas, contratos…) animavam item por item com
 * atraso de ~0,055 s cada: com 130 visitas, a última só aparecia depois de
 * ~7 s, e isso se repetia a cada recarga da lista. Agora só os primeiros itens
 * (os que cabem na tela) fazem a entrada; o resto aparece na hora.
 */
export const ANIMATED_LIST_ITEMS = 8;

export function capVariants<T>(variants: T, index: number): T | undefined {
  return index < ANIMATED_LIST_ITEMS ? variants : undefined;
}
