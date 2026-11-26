import test from 'node:test';import assert from 'node:assert/strict';import {desktopSlots} from '../src/desktop-slots.mjs';
const lines=[{id:'a',time:2},{id:'b',time:6},{id:'c',time:10},{id:'d',time:14}];
const ids=rows=>rows.map(row=>[row.line.id,row.slot,row.active]);
test('双行从左上第一句转到右下第二句，已唱行换成下一句',()=>{assert.deepEqual(ids(desktopSlots(lines,3)),[['a',0,true],['b',1,false]]);assert.deepEqual(ids(desktopSlots(lines,7)),[['c',0,false],['b',1,true]]);assert.deepEqual(ids(desktopSlots(lines,11)),[['c',0,true],['d',1,false]]);});
test('桥接移动切片与回退定位保留双行槽位，单行只显示当前句',()=>{assert.deepEqual(ids(desktopSlots(lines.slice(1),7,1)),[['c',0,false],['b',1,true]]);assert.deepEqual(ids(desktopSlots(lines,3)),[['a',0,true],['b',1,false]]);assert.deepEqual(ids(desktopSlots(lines,7,0,'single')),[['b',0,true]]);assert.deepEqual(desktopSlots([],1),[]);assert.deepEqual(ids(desktopSlots(lines,0)),[['a',0,true],['b',1,false]]);});
