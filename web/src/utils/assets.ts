const files = import.meta.glob('../embed/*.webp', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
export const asset = (name: string) => files[`../embed/${name}.webp`] ?? '';
