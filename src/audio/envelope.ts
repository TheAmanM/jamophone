export function attackTime(value: number, natural: number) {
  return value <= 8 ? .001 + (natural - .001) * value / 8 : natural + (2 - natural) * ((value - 8) / 92) ** 2
}

export function releaseTime(value: number, natural: number) {
  return value <= 40 ? .005 + (natural - .005) * value / 40 : natural + (3 - natural) * ((value - 40) / 60) ** 2
}
