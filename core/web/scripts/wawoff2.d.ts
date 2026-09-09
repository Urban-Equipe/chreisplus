declare module "wawoff2" {
  export function decompress(
    buffer: Uint8Array | Buffer,
  ): Promise<Uint8Array | Buffer>;
}
