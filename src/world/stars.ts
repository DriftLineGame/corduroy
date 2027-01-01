/**
 * The real night sky over Vancouver Island. Star places are for the year 2000, in hours and degrees, with their
 * brightness in magnitudes (smaller is brighter) and a colour: b blue-white, w white, y yellow, o orange, r red.
 * These are measured facts about the sky, not anyone's artwork.
 */
export const LAT = (49.7 * Math.PI) / 180;
const LIST = `
Orion 5.919 7.407 .5 r|5.242 -8.202 .13 b|5.419 6.350 1.64 b|5.533 -.299 2.23 b|5.604 -1.202 1.69 b|5.679 -1.943 1.77 b|5.796 -9.670 2.09 b|5.585 9.934 3.4 b|5.590 -5.910 2.77 b|5.588 -5.390 3.7 b|5.590 -4.838 4.6 b|4.831 6.961 3.19 w|4.853 5.605 3.69 b|4.904 2.441 3.72 b|4.843 8.900 4.35 w|4.915 10.151 4.65 w|6.199 14.209 4.4 b|6.126 14.768 4.4 b|6.040 9.647 4.1 w|5.906 20.276 4.4 y
CanisMajor 6.752 -16.716 -1.46 b|6.977 -28.972 1.5 b|7.140 -26.393 1.83 y|6.378 -17.956 1.98 b|7.402 -29.303 2.45 b|6.338 -30.063 3.02 b|7.050 -23.833 3.02 b|7.063 -15.633 4.1 b
CanisMinor 7.655 5.225 .34 w|7.453 8.289 2.9 b
Gemini 7.577 31.888 1.58 w|7.755 28.026 1.14 o|6.629 16.399 1.93 w|6.732 25.131 2.98 y|6.383 22.514 2.88 r|6.248 22.507 3.3 r|7.335 21.982 3.53 w|7.068 20.570 3.8 y|7.741 24.398 3.57 y|6.755 12.896 3.36 w|7.302 16.540 3.58 w|7.429 27.798 3.8 o|7.186 30.245 4.4 o|6.880 33.961 3.6 w|6.483 20.212 4.15 b
Taurus 4.599 16.509 .85 o|5.438 28.608 1.65 b|5.627 21.143 3 b|3.791 24.105 2.87 b|3.819 24.053 3.62 b|3.748 24.113 3.7 b|3.763 24.368 3.87 b|3.772 23.948 4.17 b|3.753 24.467 4.3 b|3.820 24.137 5 b|4.478 15.871 3.4 w|4.330 15.628 3.65 o|4.382 17.543 3.76 o|4.477 19.180 3.53 o|4.011 12.490 3.4 b|3.453 9.733 3.7 b|3.413 9.029 3.6 o
Auriga 5.278 45.998 .08 y|5.992 44.947 1.9 w|5.995 37.213 2.62 b|4.950 33.166 2.69 o|5.033 43.823 3 w|5.109 41.235 3.17 b|5.041 41.076 3.75 o|5.992 54.285 3.7 o
Perseus 3.405 49.861 1.8 w|3.136 40.956 2.12 b|3.080 53.506 2.93 y|3.715 47.788 3 b|3.964 40.010 2.9 b|3.902 31.884 2.85 b|2.845 55.896 3.76 o|3.086 38.840 3.4 r|3.983 35.791 4 b|3.738 32.288 3.83 b|3.158 44.857 3.8 o
Cassiopeia .675 56.537 2.24 o|.153 59.150 2.27 w|.945 60.717 2.47 b|1.430 60.235 2.68 w|1.907 63.670 3.37 b|.818 57.815 3.44 y
Andromeda .140 29.090 2.06 b|1.162 35.621 2.05 r|2.065 42.330 2.1 o|.655 30.861 3.27 o|.946 38.499 3.87 w|.830 41.079 4.5 w
Pegasus 23.079 15.205 2.48 b|23.063 28.083 2.42 r|.221 15.184 2.83 b|21.736 9.875 2.39 o|22.717 30.221 2.94 y|22.691 10.831 3.4 b|22.170 6.198 3.5 w
Aries 2.120 23.462 2 o|1.911 20.808 2.64 w|1.892 19.294 3.9 w|2.159 34.987 3 w|1.885 29.579 3.4 w|2.289 33.847 4 w
UrsaMajor 11.062 61.751 1.79 o|11.031 56.382 2.37 w|11.897 53.695 2.44 w|12.257 57.033 3.31 w|12.900 55.960 1.77 w|13.399 54.925 2.27 w|13.420 54.988 4 w|13.792 49.313 1.86 b|11.161 44.499 3 o|10.372 41.500 3.05 r|10.285 42.914 3.45 w|8.987 48.042 3.14 w|9.060 47.157 3.6 w|9.548 51.677 3.17 w|9.850 59.039 3.8 w|8.504 60.718 3.36 y|9.525 63.062 3.67 w|11.308 33.094 3.48 o|11.303 31.529 3.79 y|11.768 47.779 3.7 o
UrsaMinor 2.530 89.264 1.98 y|14.845 74.156 2.08 o|15.345 71.834 3.05 w|17.537 86.586 4.35 w|16.766 82.037 4.2 y|15.734 77.795 4.3 w|16.292 75.755 4.95 w
Draco 17.943 51.489 2.23 o|17.507 52.301 2.8 y|14.073 64.376 3.65 w|16.400 61.514 2.74 y|17.146 65.715 3.17 b|19.209 67.662 3.07 y|15.415 58.966 3.29 o|17.892 56.873 3.75 o|17.537 55.173 4.1 w|12.558 69.788 3.87 b|11.523 69.331 3.8 r|16.031 58.565 4 w|18.351 72.733 3.57 w|19.803 70.268 3.8 y
Cepheus 21.310 62.586 2.45 w|21.478 70.561 3.2 b|23.656 77.632 3.2 o|22.181 58.201 3.35 o|22.828 66.200 3.5 o|20.755 61.839 3.4 o
Cygnus 20.690 45.280 1.25 w|20.370 40.257 2.2 w|20.770 33.970 2.46 o|19.750 45.131 2.87 b|19.512 27.960 3.05 o|21.216 30.227 3.2 y|19.938 35.083 3.9 o
Lyra 18.616 38.784 .03 w|18.835 33.363 3.5 b|18.982 32.690 3.25 b|18.908 36.899 4.2 r|18.746 37.605 4.3 w
Aquila 19.846 8.868 .77 w|19.771 10.613 2.7 o|19.922 6.407 3.7 y
Leo 10.140 11.967 1.35 b|11.818 14.572 2.14 w|10.333 19.842 2 o|11.235 20.524 2.56 w|11.237 15.430 3.3 w|9.764 23.774 2.98 y|10.278 23.417 3.4 w|10.122 16.763 3.5 w|9.879 26.007 3.9 o
Cancer 8.745 18.154 3.9 o|8.275 9.186 3.5 o|8.975 11.858 4.25 w|8.721 21.469 4.66 w|8.778 28.760 4 y
Bootes 14.261 19.182 -.05 o|14.750 27.074 2.37 o|14.535 38.308 3 w|15.032 40.391 3.5 y|15.258 33.315 3.47 y|13.911 18.398 2.68 y|14.531 30.371 3.58 o|15.578 26.715 2.23 w
Virgo 13.420 -11.161 .97 b|12.694 -1.449 2.74 w|13.036 10.959 2.83 y|12.263 -17.542 2.6 b|12.573 -23.397 2.65 y|12.498 -16.515 2.95 w|12.169 -22.620 3 o
Hydra 9.460 -8.659 2 o|8.780 6.419 3.4 y|8.923 5.946 3.1 y
Lepus 5.546 -17.822 2.58 w|5.471 -20.759 2.84 y|5.091 -22.371 3.2 o|5.216 -16.206 3.3 b|5.783 -14.822 3.55 w|5.741 -22.448 3.6 w
Eridanus 5.131 -5.086 2.8 w|3.967 -13.509 2.95 r|3.549 -9.458 3.7 o|3.721 -9.763 3.5 y|4.605 -3.352 3.9 b
Cetus .727 -17.987 2.04 o|3.038 4.090 2.53 r|2.722 3.236 3.47 w|1.143 -10.182 3.45 o
South 22.961 -29.622 1.16 w|21.784 -16.127 2.85 w|21.526 -5.571 2.9 y|22.096 -.320 2.95 y|8.126 -24.304 2.8 w
Hercules 16.504 21.490 2.77 y|16.688 31.603 2.8 y|17.251 36.809 3.15 o|16.715 38.922 3.5 y`;
const TINT: Record<string, [number, number, number]> = { b: [0.72, 0.84, 1.15], w: [0.95, 0.98, 1.05], y: [1.12, 1.0, 0.8], o: [1.25, 0.88, 0.58], r: [1.35, 0.72, 0.42] };

export interface Star { group: string; /** Unit vector toward it, fixed among the stars: x to the March equinox, z to the north pole. */ at: [number, number, number]; mag: number; tint: [number, number, number] }
const spot = (raHours: number, dec: number): [number, number, number] => { const a = (raHours * Math.PI) / 12, d = (dec * Math.PI) / 180; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };
export const STARS: Star[] = LIST.trim().split('\n').flatMap((line) => {
  const i = line.indexOf(' '), group = line.slice(0, i);
  return line.slice(i + 1).split('|').map((s) => { const [ra, dec, mag, c] = s.split(' '); return { group, at: spot(+ra, +dec), mag: +mag, tint: TINT[c] }; });
});

/** Days since noon on January 1, 2000, Greenwich. The first winter is that of 2026, whose December 1 is a Tuesday like the game's. */
export function dayNumber(hour: number, day: number, year: number): number {
  const leaps = Math.floor((year + 2) / 4); // February 2028, 2032 and so on
  return 9830.833 + day + year * 365 + leaps + hour / 24;
}
/** The turn of the sky: right ascension now overhead to the south, in radians. Longitude 125.3 west. */
export function siderealAngle(hour: number, day: number, year: number): number {
  const d = dayNumber(hour, day, year);
  return (((280.46062 + 360.98564737 * d - 125.3) % 360) * Math.PI) / 180;
}
/** Rows of the turn from star places to the game's world: x east, y up, z south. */
export function skyTurn(lst: number, out: number[] = []): number[] {
  const s = Math.sin(lst), c = Math.cos(lst), sl = Math.sin(LAT), cl = Math.cos(LAT);
  out[0] = -s; out[1] = c; out[2] = 0;
  out[3] = cl * c; out[4] = cl * s; out[5] = sl;
  out[6] = sl * c; out[7] = sl * s; out[8] = -cl;
  return out;
}
/** Toward the moon, among the stars. Good to about a third of a degree. */
export function moonPlace(d: number): [number, number, number] {
  const r = Math.PI / 180, L = 218.316 + 13.176396 * d, M = (134.963 + 13.064993 * d) * r, F = (93.272 + 13.22935 * d) * r, D = (297.85 + 12.190749 * d) * r, S = (357.529 + 0.98560028 * d) * r;
  const lon = (L + 6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * M) - 0.186 * Math.sin(S)) * r, lat = (5.128 * Math.sin(F) + 0.28 * Math.sin(M + F)) * r, e = 23.439 * r;
  const x = Math.cos(lat) * Math.cos(lon), y = Math.cos(lat) * Math.sin(lon), z = Math.sin(lat);
  return [x, y * Math.cos(e) - z * Math.sin(e), y * Math.sin(e) + z * Math.cos(e)];
}
/** Toward the sun, among the stars. */
export function sunPlace(d: number): [number, number, number] {
  const r = Math.PI / 180, g = (357.529 + 0.98560028 * d) * r, l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  return [Math.cos(l), Math.sin(l) * Math.cos(e), Math.sin(l) * Math.sin(e)];
}
/** How much of the moon's face is lit, 0 new to 1 full. */
export function moonLit(d: number): number { const m = moonPlace(d), s = sunPlace(d); return (1 - (m[0] * s[0] + m[1] * s[1] + m[2] * s[2])) / 2; }
