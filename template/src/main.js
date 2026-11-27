import { start } from 'face-engine';
import site from '../site.json';
import __ID__ from './characters/__ID__/index.js';

start({ site, characters: { __ID__ } });
