import * as T from 'three/tsl';

/**
 * three's shading language, untyped. Its published types reject many valid node graphs,
 * and the shaders are checked by rendering them anyway.
 */
export const TSL = T as any;
export type Node = any;
