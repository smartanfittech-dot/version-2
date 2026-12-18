/** `.../output/8_2.anim.bin.br` -> `8_2`, the key its `rehab_log` entry sits under. */
export const clipStem = (animPath: string) => (animPath.split('/').pop() ?? '').replace(/\.anim\.bin(\.br)?$/, '');
