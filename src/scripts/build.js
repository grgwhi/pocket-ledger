#!/usr/bin/env node
// 构建：web/ → 单文件 index.html（esbuild bundle JS + 合并 CSS）
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const ESBUILD = process.env.ESBUILD || '/workspace/tools/esbuild/package/bin/esbuild';

const cssFiles = [
  'web/ui/theme/tokens.css',
  'web/ui/theme/components.css',
  'web/ui/theme/motion.css',
  'web/ui/theme/themes/themes.css',
  'web/ui/theme/uistyles.css',
  'web/ui/theme/uistyles-global.css',
  'web/ui/theme/splash.css',
];
const css = cssFiles.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');

const outJs = path.join(ROOT, '.build', 'bundle.js');
fs.mkdirSync(path.dirname(outJs), { recursive: true });
execFileSync(ESBUILD, [path.join(ROOT, 'web/main.js'), '--bundle', '--format=iife', '--minify', '--target=es2018', '--outfile=' + outJs], { stdio: 'inherit' });
const js = fs.readFileSync(outJs, 'utf8');

// 应用内更新日志：由 /workspace/记账本.html 的 CHANGELOG 自动生成（唯一来源，避免漏版本）
let clHtml = '';
try { clHtml = require('./changelog_html.js').buildChangelogHtml(); } catch (e) { console.warn('changlog build skipped', e.message); }

const tpl = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
const html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js).replace('/*__CHANGELOG__*/', () => clHtml);
const outHtml = path.join(ROOT, 'web/dist/index.html');
fs.mkdirSync(path.dirname(outHtml), { recursive: true });
fs.writeFileSync(outHtml, html);
const target = process.argv[2];
if (target) { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, html); }
console.log('built', outHtml, html.length, 'bytes');
