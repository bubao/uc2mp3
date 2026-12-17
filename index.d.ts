/// <reference types="node" />
import { Transform } from 'node:stream';

declare function uc2mp3(input: Buffer): Buffer;

declare namespace uc2mp3 {
	/** 同步解码，返回新 Buffer，不修改入参 */
	function decode(input: Buffer): Buffer;
	/** 就地解码，改写并返回同一个 Buffer */
	function decodeInPlace(input: Buffer): Buffer;
	/** 创建解码 Transform 流 */
	function createDecodeStream(): Transform;
}

export = uc2mp3;
