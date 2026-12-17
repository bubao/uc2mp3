#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { createDecodeStream } = require('../index.js');

const USAGE = `用法: uc2mp3 [选项] <文件或目录...>

把网易云音乐缓存文件 (.uc! / .uc) 解码成 .mp3。

选项:
  -o, --out <目录>   输出目录，默认与源文件同目录
  -j, --jobs <数量>  并发任务数，默认 4
  -h, --help         显示本帮助
  -V, --version      显示版本`;

const CACHE_EXTS = new Set(['.uc!', '.uc']);
const DEFAULT_JOBS = 4;

function parseArgs(argv) {
	const options = { inputs: [], out: null, jobs: DEFAULT_JOBS, help: false, version: false };

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '-h' || arg === '--help') {
			options.help = true;
		} else if (arg === '-V' || arg === '--version') {
			options.version = true;
		} else if (arg === '-o' || arg === '--out' || arg === '-j' || arg === '--jobs') {
			const value = argv[i + 1];
			if (value === undefined) {
				throw new Error(`${arg} 需要一个参数`);
			}
			i += 1;
			if (arg === '-o' || arg === '--out') {
				options.out = value;
			} else {
				const jobs = Number(value);
				if (!Number.isInteger(jobs) || jobs < 1) {
					throw new Error(`--jobs 必须是正整数，收到: ${value}`);
				}
				options.jobs = jobs;
			}
		} else if (arg.startsWith('--out=')) {
			options.out = arg.slice('--out='.length);
		} else if (arg.startsWith('--jobs=')) {
			const jobs = Number(arg.slice('--jobs='.length));
			if (!Number.isInteger(jobs) || jobs < 1) {
				throw new Error(`--jobs 必须是正整数，收到: ${arg.slice('--jobs='.length)}`);
			}
			options.jobs = jobs;
		} else if (arg.startsWith('-')) {
			throw new Error(`未知选项: ${arg}`);
		} else {
			options.inputs.push(arg);
		}
	}

	return options;
}

function collectFiles(inputs) {
	const files = [];
	for (const input of inputs) {
		let stat;
		try {
			stat = fs.statSync(input);
		} catch {
			throw new Error(`路径不存在: ${input}`);
		}
		if (stat.isDirectory()) {
			walk(input, files);
		} else {
			files.push(input);
		}
	}
	return files;
}

function walk(dir, files) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			walk(full, files);
		} else if (entry.isFile() && CACHE_EXTS.has(path.extname(entry.name))) {
			files.push(full);
		}
	}
}

function outputPathFor(source, outDir) {
	const base = path.basename(source, path.extname(source)) + '.mp3';
	return path.join(outDir || path.dirname(source), base);
}

async function convert(source, destination) {
	await fs.promises.mkdir(path.dirname(destination), { recursive: true });
	await pipeline(
		fs.createReadStream(source),
		createDecodeStream(),
		fs.createWriteStream(destination),
	);
}

/** 有限并发：limit 条车道按序取任务 */
async function runAll(tasks, limit) {
	let next = 0;
	const lanes = Array.from({ length: Math.max(1, Math.min(limit, tasks.length)) }, async () => {
		while (next < tasks.length) {
			const index = next;
			next += 1;
			await tasks[index]();
		}
	});
	await Promise.all(lanes);
}

async function main(argv) {
	let options;
	try {
		options = parseArgs(argv);
	} catch (error) {
		console.error(`${error.message}\n\n${USAGE}`);
		return 1;
	}

	if (options.help) {
		console.log(USAGE);
		return 0;
	}
	if (options.version) {
		console.log(require('../package.json').version);
		return 0;
	}
	if (options.inputs.length === 0) {
		console.error(USAGE);
		return 1;
	}

	let sources;
	try {
		sources = collectFiles(options.inputs);
	} catch (error) {
		console.error(error.message);
		return 1;
	}
	const cacheFiles = sources.filter((file) => CACHE_EXTS.has(path.extname(file)));
	if (cacheFiles.length === 0) {
		console.error('没有找到 .uc! 或 .uc 文件');
		return 1;
	}

	const outDir = options.out === null ? null : path.resolve(options.out);
	const tasks = cacheFiles.map((source) => async () => {
		const destination = outputPathFor(source, outDir);
		try {
			await convert(source, destination);
			console.log(`${source} -> ${destination}`);
		} catch (error) {
			console.error(`失败 ${source}: ${error.message}`);
			throw error;
		}
	});

	let failures = 0;
	const counted = tasks.map((task) => async () => {
		try {
			await task();
		} catch {
			failures += 1;
		}
	});

	await runAll(counted, options.jobs);
	console.log(`完成 ${cacheFiles.length - failures} 个，失败 ${failures} 个`);
	return failures === 0 ? 0 : 1;
}

if (require.main === module) {
	main(process.argv.slice(2)).then((code) => {
		process.exitCode = code;
	}, (error) => {
		console.error(error);
		process.exitCode = 1;
	});
}

module.exports = { main, parseArgs, collectFiles };
