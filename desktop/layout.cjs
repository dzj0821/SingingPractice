// These dimensions never depend on rounded bounds returned during a drag.
function overlaySize(layout='dual',translation=true,workWidth=658){
  const width=Math.max(320,Math.min(658,Number.isFinite(workWidth)?workWidth:658));
  return {width:Math.round(width),height:(layout==='single'?1:2)*(translation?82:60)};
}
module.exports={overlaySize};
