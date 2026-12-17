'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const decode = require('../index.js');
const { decodeInPlace, createDecodeStream } = require('../index.js');

/** 确定性伪随机字节序列，保证测试可重复 */
function pattern(size) {
	const buf = Buffer.alloc(size);
	for (let i = 0; i < size; i += 1) {
		buf[i] = (i * 31 + 7) & 0xff;
	}
	return buf;
}

test('已知向量：逐字节异或 0xA3', () => {
	const input = Buffer.from([0x00, 0xff, 0x55, 0xaa, 0x0f]);
	const expected = Buffer.from([0xa3, 0x5c, 0xf6, 0x09, 0xac]);
	assert.deepEqual(decode(input), expected);
});

test('拒绝非 Buffer 入参', () => {
	assert.throws(() => decode('not a buffer'), TypeError);
	assert.throws(() => decode(null), TypeError);
	assert.throws(() => decode(new Uint8Array(4)), TypeError);
});

test('大 buffer 两次解码还原', () => {
	const original = pattern(5 * 1024 * 1024 + 3); // 覆盖尾部不足 4 字节的余数
	const encoded = decode(original);
	assert.notDeepEqual(encoded, original);
	assert.deepEqual(decode(encoded), original);
});

test('对齐与非对齐输入结果逐字节一致', () => {
	const size = 9 * 1024; // > 8 KiB Buffer pool，独立分配，byteOffset 为 0
	const aligned = pattern(size);
	assert.equal(aligned.byteOffset % 4, 0);

	// byteOffset = 1，触发逐字节分支
	const unaligned = Buffer.from(aligned).subarray(1, 1 + size);
	assert.equal(unaligned.byteOffset % 4, 1);

	const expected = decode(aligned).subarray(1, 1 + size);
	assert.deepEqual(decode(unaligned), expected);
});

test('空 buffer 与不足 4 字节', () => {
	assert.equal(decode(Buffer.alloc(0)).length, 0);
	for (const size of [1, 2, 3]) {
		const original = pattern(size);
		assert.deepEqual(decode(decode(original)), original);
	}
});

test('decode 不修改入参', () => {
	const original = pattern(4096);
	const encoded = decode(original);
	const snapshot = Buffer.from(encoded);
	decode(encoded);
	assert.deepEqual(encoded, snapshot);
});

test('decodeInPlace 改写并返回同一 buffer', () => {
	const original = pattern(100_000 + 7);
	const buf = Buffer.from(decode(original));
	const returned = decodeInPlace(buf);
	assert.equal(returned, buf); // 同一引用
	assert.deepEqual(buf, original);
	assert.throws(() => decodeInPlace('not a buffer'), TypeError);
});

test('流式解码在任意块边界下结果一致', async () => {
	const original = pattern(10_000 + 7);
	const encoded = decode(original);

	for (const chunkSize of [1, 2, 3, 7, 64, 4096]) {
		const stream = createDecodeStream();
		const chunks = [];
		const collected = (async () => {
			for await (const chunk of stream) {
				chunks.push(chunk);
			}
		})();

		for (let i = 0; i < encoded.length; i += chunkSize) {
			stream.write(encoded.subarray(i, i + chunkSize));
		}
		stream.end();
		await collected;

		assert.deepEqual(Buffer.concat(chunks), original, `chunkSize=${chunkSize}`);
	}
});
