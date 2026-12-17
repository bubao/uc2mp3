'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const decode = require('../index.js');

const CLI = path.join(__dirname, '..', 'bin', 'uc2mp3.js');

function fixture(size = 1000) {
	const buf = Buffer.alloc(size);
	for (let i = 0; i < size; i += 1) {
		buf[i] = (i * 7 + 3) & 0xff;
	}
	return buf;
}

function runCli(...args) {
	return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}

test('CLI 转换单个文件并写入指定输出目录', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uc2mp3-cli-'));
	try {
		const original = fixture();
		const source = path.join(dir, 'song.uc!');
		fs.writeFileSync(source, decode(original));

		const result = runCli(source, '-o', path.join(dir, 'out'));
		assert.equal(result.status, 0, result.stderr);

		const destination = path.join(dir, 'out', 'song.mp3');
		assert.deepEqual(fs.readFileSync(destination), original);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('CLI 递归处理目录下的缓存文件', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uc2mp3-cli-'));
	try {
		const nested = path.join(dir, 'Cache', '10800');
		fs.mkdirSync(nested, { recursive: true });

		const first = fixture(2048);
		const second = fixture(4096);
		fs.writeFileSync(path.join(dir, 'Cache', 'a.uc!'), decode(first));
		fs.writeFileSync(path.join(nested, 'b.uc'), decode(second));

		const result = runCli(dir);
		assert.equal(result.status, 0, result.stderr);

		assert.deepEqual(fs.readFileSync(path.join(dir, 'Cache', 'a.mp3')), first);
		assert.deepEqual(fs.readFileSync(path.join(nested, 'b.mp3')), second);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

test('CLI 对不存在的路径返回非零退出码', () => {
	const result = runCli('/tmp/uc2mp3-definitely-missing-path');
	assert.notEqual(result.status, 0);
	assert.match(result.stderr, /路径不存在/);
});

test('CLI 支持 --version 与 --help', () => {
	const version = runCli('--version');
	assert.equal(version.status, 0);
	assert.match(version.stdout, /^\d+\.\d+\.\d+/);

	const help = runCli('--help');
	assert.equal(help.status, 0);
	assert.match(help.stdout, /用法: uc2mp3/);
});
