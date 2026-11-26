export const desktopThemes = /** @type {const} */ ([
  {id:'netease-red',name:'网易红',active:'#ff6b75',ruby:'#ffc5c9',translation:'#ffe5e7'},
  {id:'sunset',name:'落日晖',active:'#ffb878',ruby:'#ffdfbc',translation:'#fff0de'},
  {id:'pink',name:'可爱粉',active:'#ff94d1',ruby:'#ffd0ec',translation:'#ffe8f5'},
  {id:'sky-blue',name:'天际蓝',active:'#73c9ff',ruby:'#c1e9ff',translation:'#e2f4ff'},
  {id:'fresh-green',name:'清新绿',active:'#6aefaa',ruby:'#c3ffdb',translation:'#e2ffeb'},
  {id:'purple',name:'活力紫',active:'#c59bff',ruby:'#e4d2ff',translation:'#f1e9ff'},
  {id:'yellow',name:'温柔黄',active:'#ffe680',ruby:'#fff2bd',translation:'#fff8df'},
  {id:'gray',name:'低调灰',active:'#c0c5d0',ruby:'#dee1e8',translation:'#eceef3'},
]);

export function getDesktopTheme(id = 'fresh-green') {
  return desktopThemes.find(theme=>theme.id===id) || desktopThemes[4];
}

export function desktopThemeStyle(id = 'fresh-green') {
  const theme=getDesktopTheme(id);
  return {'--desktop-active':theme.active,'--desktop-idle':'#ffffff','--desktop-ruby':theme.ruby,'--desktop-translation':theme.translation};
}
