import type { ParsedMultiPayload } from './types';

export interface ParserApi {
  parseSTL(buffer: ArrayBuffer, fileName: string): Promise<ParsedMultiPayload>;
  parseOBJ(text: string, fileName: string): Promise<ParsedMultiPayload>;
  parse3MF(buffer: ArrayBuffer, fileName: string): Promise<ParsedMultiPayload>;
}
