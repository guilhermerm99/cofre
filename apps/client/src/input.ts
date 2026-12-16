export type PressHandler = (x: number, y: number) => void;

/**
 * Converte clique/toque e Espaço/Enter em "press" com coordenadas lógicas (320x240).
 * Teclado gera press no centro da tela. Autorepeat de tecla é ignorado.
 */
export function bindInput(target: HTMLElement, toLogical: (cx: number, cy: number) => [number, number], onPress: PressHandler): () => void {
  const pointer = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const [x, y] = toLogical(e.clientX, e.clientY);
    onPress(x, y);
  };
  const key = (e: KeyboardEvent) => {
    if (e.repeat || (e.code !== 'Space' && e.code !== 'Enter')) return;
    e.preventDefault();
    onPress(160, 120);
  };
  target.addEventListener('pointerdown', pointer);
  window.addEventListener('keydown', key);
  return () => {
    target.removeEventListener('pointerdown', pointer);
    window.removeEventListener('keydown', key);
  };
}
