/** Время видеокарты на кадр. Есть не на каждом телефоне; меряем один кадр из десяти, чтобы сам замер не мешал. */
const EVERY = 10,
  TIME = 0x88bf,
  DISJOINT = 0x8fbb;
export class GpuClock {
  /** Включает только страница ?test. */
  on = false;
  /** Готовые замеры: [часы страницы, миллисекунды]. Забирает и чистит тот, кто читает. */
  done: [number, number][] = [];
  readonly able: boolean;
  private wait: { q: WebGLQuery; at: number }[] = [];
  private n = 0;
  private open = false;
  constructor(private gl: WebGL2RenderingContext) {
    this.able = !!gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }
  begin() {
    if (!this.on || !this.able) return;
    // готовое тоже забираем раз в десять кадров: каждый вопрос видеокарте чего-то стоит
    if (this.n++ % EVERY) return;
    this.read();
    if (this.wait.length > 3) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(TIME, q);
    this.wait.push({ q, at: performance.now() });
    this.open = true;
  }
  end() {
    if (this.open) this.gl.endQuery(TIME);
    this.open = false;
  }
  private read() {
    const { gl, wait } = this;
    // после сбоя часов видеокарты все незаконченные замеры неверны
    const broken = wait.length && gl.getParameter(DISJOINT);
    while (wait.length && (broken || gl.getQueryParameter(wait[0]!.q, gl.QUERY_RESULT_AVAILABLE))) {
      const { q, at } = wait.shift()!;
      if (!broken) this.done.push([at, gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6]);
      gl.deleteQuery(q);
    }
  }
}
