import svelte from 'rollup-plugin-svelte';
import commonjs from '@rollup/plugin-commonjs';
import resolve from '@rollup/plugin-node-resolve';
import livereload from 'rollup-plugin-livereload';
import terser from '@rollup/plugin-terser';
import css from 'rollup-plugin-css-only';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { optimize } from 'svgo';

const production = !process.env.ROLLUP_WATCH;

function cleanBuildChunks() {
    return {
        name: 'clean-build-chunks',
        buildStart() {
            const buildDir = path.resolve('public/build');
            if (!fs.existsSync(buildDir)) return;
            for (const file of fs.readdirSync(buildDir)) {
                if (file.startsWith('chunk-') || file.endsWith('.map')) {
                    try { fs.rmSync(path.join(buildDir, file), { force: true }); } catch {}
                }
            }
        }
    };
}

function serve() {
    let server;

    function toExit() {
        if (server) server.kill(0);
    }

    return {
        writeBundle() {
            if (server) return;
            server = spawn('npm', ['run', 'start', '--', '--dev'], {
                stdio: ['ignore', 'inherit', 'inherit'],
                shell: true
            });

            process.on('SIGTERM', toExit);
            process.on('exit', toExit);
        }
    };
}

export default {
    input: 'src/app/app.js',
    output: {
        sourcemap: !production,
        format: 'es',
        dir: 'public/build',
        entryFileNames: 'app-main.js',
        chunkFileNames: 'chunk-[name]-[hash].js'
    },
    plugins: [
        cleanBuildChunks(),
        {
            name: 'classic-esm-bootstrap',
            writeBundle() {
                fs.writeFileSync(
                    path.resolve('public/build/bundle.js'),
                    'import("./app-main.js");\n',
                    'utf8'
                );
            }
        },
        svelte({
            compilerOptions: {
                dev: !production
            },
            onwarn: (warning, handler) => {
                if (warning.code.startsWith("a11y-")) return;
                handler(warning);
            }
        }),
        {
            name: 'svg-icons',
            transform(source, id) {
                if (!id.endsWith('.svg')) return null;
                const { data } = optimize(source, {
                    path: id,
                    plugins: ['removeDimensions', 'preset-default'],
                });
                return { code: 'export default ' + JSON.stringify(data), map: { mappings: '' } };
            }
        },
        resolve({
            browser: true,
            dedupe: ['svelte']
        }),
        css({ output: 'bundle.css' }),
        commonjs(),
        !production && serve(),
        !production && livereload('public'),
        production && terser({
            compress: {
                passes: 2,
                ecma: 2020,
            },
            format: {
                comments: false,
            },
        }),
        
    ],
    watch: {
        clearScreen: false
    }
};