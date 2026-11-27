import { defineConfig } from 'vite';
import { faceEngine } from 'face-engine/vite';

export default defineConfig({ plugins: [faceEngine()] });
