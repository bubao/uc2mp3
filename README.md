# uc2mp3

把网易云音乐缓存文件 `.uc!` 解码成 `.mp3`：逐字节异或 `0xA3` 即可还原。

## 安装

```sh
npm install uc2mp3
```

## 用法

```js
const fs = require('node:fs');
const decode = require('uc2mp3');

const mp3 = decode(fs.readFileSync('1.uc!'));
fs.writeFileSync('1.mp3', mp3);
```

已经拿到 `Buffer` 且不介意原始 `.uc!` 数据被改写时，用就地版本更快也更省内存：

```js
const fs = require('node:fs');
const { decodeInPlace } = require('uc2mp3');

const raw = fs.readFileSync('1.uc!');
fs.writeFileSync('1.mp3', decodeInPlace(raw)); // raw 本身已被改写为 mp3
```

大文件建议走流式接口，避免整文件读入内存后再复制一份：

```js
const fs = require('node:fs');
const { createDecodeStream } = require('uc2mp3');

fs.createReadStream('1.uc!')
  .pipe(createDecodeStream())
  .pipe(fs.createWriteStream('1.mp3'));
```

## API

- `decode(buffer)` → `Buffer`：同步解码，返回新 Buffer，不修改入参；入参不是 `Buffer` 时抛 `TypeError`。
- `decodeInPlace(buffer)` → `Buffer`：就地解码，改写并返回同一个 Buffer，省一次输出分配。
- `createDecodeStream()` → `Transform`：分块解码，块边界任意。

## 原理与性能

`.uc!` 的每个字节都是原始 MP3 字节与 `0xA3` 异或的结果，而异或运算是对合的——对同一数据再做一次异或即还原。

实现按 32 位字批量异或 `0xA3A3A3A3`（小端下与逐字节等价），当 `byteOffset` 非 4 对齐时自动退回逐字节路径。本机实测（Apple Silicon，Node v24.2.0）：

| 场景 | 20 MiB | 64 MiB |
| --- | --- | --- |
| 原实现 `Buffer#map` 逐字节回调 | ~104 ms | ~330 ms |
| `decode`（新分配输出） | ~4.5 ms | ~16 ms |
| `decodeInPlace`（就地改写） | ~3.6 ms | ~11 ms |

`decodeInPlace` 的数字含每轮新建输入副本的开销（约 1.5–4.5 ms，因它必须就地改数据）；真实调用里 `fs.readFileSync` 返回的 Buffer 可直接改写，扣掉副本后净耗时约 2 ms / 7 ms，比 `decode` 快四成以上。

端到端（读文件 + 解码 + 写文件）20 MiB 实测 31–38 ms，其中解码只占 4 ms 左右，主要成本在磁盘 I/O。因此处理大量缓存文件时，并行处理多个文件、让 I/O 与计算重叠，比继续压理解码更划算；单核 XOR 已接近纯 JS 的合理上限，再要数量级提升就得引入 SIMD/原生扩展，届时零依赖和跨平台构建的代价会超过收益。

## License

MIT
