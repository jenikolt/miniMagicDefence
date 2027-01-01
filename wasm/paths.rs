// Ядро дорог: поле расстояний до замка по всей карте. Зовёт его только src/sim/paths.ts, собирает node tools/wasm.mjs.
// Память своя и постоянная: страница пишет COST, OPEN, WALL и истоки, зовёт build, читает DIST, NEXT, AIM. Ни выделений, ни роста памяти.
// Порядок действий и точность чисел (f64 в счёте, f32 в хранении) — часть правил: от них зависит, пойдёт ли партия по зерну так же. Сверяет qa/paths-wasm.test.mjs.
#![allow(static_mut_refs)]

/// Наибольшая карта — 128×128.
const MAX: usize = 128 * 128;
/// Каждое ребро улучшает клетку не больше раза: восемь на клетку и истоки.
const HEAP: usize = MAX * 9;
const DX: [i32; 8] = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ: [i32; 8] = [0, 0, 1, -1, 1, -1, 1, -1];

static mut COST: [f32; MAX] = [0.0; MAX];
static mut OPEN: [u8; MAX] = [0; MAX];
/// 1 — в клетке стоит башня.
static mut WALL: [u8; MAX] = [0; MAX];
/// Истоки: клетка и начальное расстояние.
static mut SEED: [u32; MAX] = [0; MAX];
static mut FROM: [f32; MAX] = [0.0; MAX];
static mut DIST: [f32; MAX] = [0.0; MAX];
static mut NEXT: [i16; MAX] = [0; MAX];
static mut AIM: [i16; MAX] = [0; MAX];
static mut KEY: [f32; HEAP] = [0.0; HEAP];
static mut VAL: [u32; HEAP] = [0; HEAP];

/// Адрес массива: 0 COST, 1 OPEN, 2 WALL, 3 SEED, 4 FROM, 5 DIST, 6 NEXT, 7 AIM.
#[no_mangle]
pub extern "C" fn at(k: u32) -> usize {
    unsafe {
        match k {
            0 => COST.as_ptr() as usize,
            1 => OPEN.as_ptr() as usize,
            2 => WALL.as_ptr() as usize,
            3 => SEED.as_ptr() as usize,
            4 => FROM.as_ptr() as usize,
            5 => DIST.as_ptr() as usize,
            6 => NEXT.as_ptr() as usize,
            _ => AIM.as_ptr() as usize,
        }
    }
}

macro_rules! g {
    ($a:ident, $i:expr) => {
        *$a.as_mut_ptr().add($i as usize)
    };
}

#[inline(always)]
unsafe fn free(i: i32) -> bool {
    g!(OPEN, i) == 1 && g!(WALL, i) == 0
}
#[inline(always)]
unsafe fn push(n: &mut usize, k: f32, v: u32) {
    let mut i = *n;
    *n += 1;
    while i > 0 {
        let p = (i - 1) >> 1;
        if g!(KEY, p) <= k {
            break;
        }
        g!(KEY, i) = g!(KEY, p);
        g!(VAL, i) = g!(VAL, p);
        i = p;
    }
    g!(KEY, i) = k;
    g!(VAL, i) = v;
}
/// Взгляд вперёд не дальше шести клеток: для каждого смещения заранее известно, какие клетки заденет идущий (с запасом на плечи).
/// RAYS[смещение] — начало списка в STEPS, там пары (dx, dz); LENS — сколько их.
const SPAN: i32 = 6;
const WIDE: i32 = SPAN * 2 + 1;
const RAYS: usize = (WIDE * WIDE) as usize;
static mut LENS: [u8; RAYS] = [0; RAYS];
static mut STEPS: [[i8; 2]; RAYS * 40] = [[0; 2]; RAYS * 40];
static mut READY: bool = false;
unsafe fn prepare() {
    let mut r = 0;
    while r < WIDE * WIDE {
        let dx = (r % WIDE - SPAN) as f64;
        let dz = (r / WIDE - SPAN) as f64;
        let l = (dx * dx + dz * dz).sqrt();
        let n = (l * 3.0).ceil() as i32;
        let px = (-dz / l) * 0.35;
        let pz = (dx / l) * 0.35;
        let mut c = 0usize;
        let mut k = 1;
        while k <= n {
            let x = 64.5 + (dx * k as f64) / n as f64;
            let z = 64.5 + (dz * k as f64) / n as f64;
            for side in [1.0, -1.0] {
                let e = [((x + px * side) as i32 - 64) as i8, ((z + pz * side) as i32 - 64) as i8];
                let mut j = 0;
                while j < c && g!(STEPS, r as usize * 40 + j) != e {
                    j += 1;
                }
                if j == c && c < 40 {
                    g!(STEPS, r as usize * 40 + c) = e;
                    c += 1;
                }
            }
            k += 1;
        }
        g!(LENS, r) = c as u8;
        r += 1;
    }
    READY = true;
}
#[inline(always)]
unsafe fn clear(a: i32, b: i32, s: i32) -> bool {
    core::hint::assert_unchecked(s > 0);
    let r = ((b / s - a / s + SPAN) * WIDE + b % s - a % s + SPAN) as usize;
    let mut j = 0;
    while j < g!(LENS, r) as usize {
        let e = g!(STEPS, r * 40 + j);
        if !free(a + e[1] as i32 * s + e[0] as i32) {
            return false;
        }
        j += 1;
    }
    true
}

/// Посчитать поле: size — сторона карты, seeds — сколько истоков, wall — цена прохода через башню, look — считать ли взгляд вперёд.
#[no_mangle]
pub unsafe extern "C" fn build(size: i32, seeds: u32, wall: f64, look: u32) {
    if size < 1 || size > 128 {
        return;
    }
    let all = (size * size) as usize;
    let mut i = 0;
    while i < all {
        g!(DIST, i) = f32::INFINITY;
        g!(NEXT, i) = -1;
        i += 1;
    }
    let mut n = 0usize;
    let mut q = 0;
    while q < seeds {
        let i = g!(SEED, q);
        let d = g!(FROM, q);
        if d < g!(DIST, i) {
            g!(DIST, i) = d;
            push(&mut n, d, i);
        }
        q += 1;
    }
    while n > 0 {
        let k = KEY[0];
        let v = VAL[0] as i32;
        n -= 1;
        if n > 0 {
            let lk = g!(KEY, n);
            let lv = g!(VAL, n);
            let mut i = 0usize;
            loop {
                let mut c = 2 * i + 1;
                if c >= n {
                    break;
                }
                if c + 1 < n && g!(KEY, c + 1) < g!(KEY, c) {
                    c += 1;
                }
                if g!(KEY, c) >= lk {
                    break;
                }
                g!(KEY, i) = g!(KEY, c);
                g!(VAL, i) = g!(VAL, c);
                i = c;
            }
            g!(KEY, i) = lk;
            g!(VAL, i) = lv;
        }
        let dv = g!(DIST, v);
        if k > dv {
            continue;
        }
        core::hint::assert_unchecked(size > 0);
        let x = v % size;
        let z = v / size;
        let here = g!(COST, v) as f64 + if g!(WALL, v) != 0 { wall } else { 0.0 };
        let mut d = 0;
        while d < 8 {
            let a = x + DX[d as usize & 7];
            let b = z + DZ[d as usize & 7];
            let slant = d > 3;
            d += 1;
            if a < 0 || b < 0 || a >= size || b >= size {
                continue;
            }
            let u = b * size + a;
            // углы не срезаем
            if g!(OPEN, u) == 0 || (slant && (!free(z * size + a) || !free(b * size + x))) {
                continue;
            }
            let there = g!(COST, u) as f64 + if g!(WALL, u) != 0 { wall } else { 0.0 };
            let w = dv as f64 + ((here + there) / 2.0) * if slant { 1.414 } else { 1.0 };
            if w < g!(DIST, u) as f64 - 1e-4 {
                let f = w as f32;
                g!(DIST, u) = f;
                g!(NEXT, u) = v as i16;
                push(&mut n, f, u as u32);
            }
        }
    }
    if look == 0 {
        return;
    }
    if !READY {
        prepare();
    }
    // взгляд вперёд: шаг не по клеткам, а по прямой, пока она свободна
    let mut i = 0;
    while i < all as i32 {
        let mut to = g!(NEXT, i) as i32;
        if to >= 0 && g!(WALL, to) == 0 {
            let mut k = 0;
            while k < 5 {
                let m = g!(NEXT, to) as i32;
                if m < 0 || !clear(i, m, size) {
                    break;
                }
                to = m;
                k += 1;
            }
        }
        g!(AIM, i) = to as i16;
        i += 1;
    }
}
