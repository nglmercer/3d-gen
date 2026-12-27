// The binary transport deliberately passes through arbitrary glTF extensions.
// Each consumer narrows the parts of the JSON document that it interprets.
export function readGLB(input: Uint8Array | ArrayBuffer): { doc: any; data: Uint8Array };
export function writeGLB(doc: object, data: Uint8Array, extra?: Uint8Array[]): Uint8Array;
export function withSprings(input: Uint8Array | ArrayBuffer, profile: object, options?: { replace?: boolean }): Uint8Array;
