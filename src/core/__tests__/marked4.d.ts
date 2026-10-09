declare module 'marked4' {
  export const marked: {
    parse(source: string, options?: { gfm?: boolean }): string;
    parseInline(source: string): string;
  };
}
