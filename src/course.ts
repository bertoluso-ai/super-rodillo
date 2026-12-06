// Recorrido: altitud y curvatura en funcion de la distancia (m). Bucle de ~12 km con un puerto.
export function elevation(d: number): number {
  const x = d % 12000;
  return 40 * Math.sin(x / 700) + 120 * Math.exp(-Math.pow((x - 7000) / 1800, 2)) + 0.004 * x;
}
export function gradeAt(d: number): number {
  return (elevation(d + 5) - elevation(d - 5)) / 10;
}
export function lateral(d: number): number {
  return 60 * Math.sin(d / 400) + 25 * Math.sin(d / 130);
}
