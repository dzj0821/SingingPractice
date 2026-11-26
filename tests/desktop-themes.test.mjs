import test from 'node:test';
import assert from 'node:assert/strict';
import {desktopThemes,getDesktopTheme,desktopThemeStyle} from '../src/desktop-themes.mjs';

test('桌面歌词提供八种独立配色，顺序与选择列表一致',()=>{
  assert.deepEqual(desktopThemes.map(theme=>theme.name),['网易红','落日晖','可爱粉','天际蓝','清新绿','活力紫','温柔黄','低调灰']);
  assert.equal(new Set(desktopThemes.map(theme=>theme.id)).size,8);
  assert.equal(new Set(desktopThemes.map(theme=>theme.active)).size,8);
});

test('没有保存配色或旧设置无效时，统一回退到清新绿',()=>{
  for(const id of [undefined,null,'','unknown','url(unsafe)']){
    assert.equal(getDesktopTheme(id).id,'fresh-green');
    assert.deepEqual(desktopThemeStyle(id),desktopThemeStyle('fresh-green'));
  }
});

test('每种配色同时提供正文高亮、未唱文字、假名和译文的安全颜色',()=>{
  for(const theme of desktopThemes){
    assert.equal(getDesktopTheme(theme.id),theme);
    const style=desktopThemeStyle(theme.id);
    assert.equal(style['--desktop-active'],theme.active);
    assert.equal(style['--desktop-idle'],'#ffffff');
    assert.equal(style['--desktop-ruby'],theme.ruby);
    assert.equal(style['--desktop-translation'],theme.translation);
    for(const value of Object.values(style))assert.match(value,/^#[a-f0-9]{6}$/);
  }
});
