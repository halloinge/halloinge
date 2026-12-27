// Runs in Espruino RAM. Never reset(), save(), or overwrite the user's flash.
function puckProgram(config, token) {
  return `\x10(function(){
if(typeof Puck==='undefined'){Bluetooth.println('OMAT:'+JSON.stringify({token:${JSON.stringify(
    token
  )},kind:'error',message:'Kein Puck.js erkannt'}));return;}
function stopPuck(p){if(p.stopped)return;p.stopped=true;
if(p.timer!==undefined){try{clearInterval(p.timer);}catch(e){}delete p.timer;}
if(p.watch!==undefined){try{clearWatch(p.watch);}catch(e){}delete p.watch;}
if(p.accel)Puck.removeListener('accel',p.accel);
if(p.motion){p.motion=false;Puck.accelOff();}
if(p.stop)NRF.removeListener('disconnect',p.stop);}
if(global.omatPuck)stopPuck(global.omatPuck);
var s=global.omatPuck={seq:0,last:0,previous:null,hits:0,motion:false};
var token=${JSON.stringify(token)},cfg=${JSON.stringify(config)};
s.emit=function(kind,data){Bluetooth.println('OMAT:'+JSON.stringify({token:token,seq:++s.seq,kind:kind,data:data}));};
s.signal=function(kind){var now=getTime();if(kind==='button'&&!cfg.buttonEnabled){s.emit(kind,{});return;}if(now-s.last<cfg.cooldownSeconds)return;s.last=now;s.emit(kind,{});};
s.accel=function(e){var a=e.acc,g=e.gyro,p=s.previous;s.previous=a;if(!p)return;
var delta=Math.sqrt(Math.pow(a.x-p.x,2)+Math.pow(a.y-p.y,2)+Math.pow(a.z-p.z,2))/8192;
var rotation=Math.sqrt(g.x*g.x+g.y*g.y+g.z*g.z)/134;
var thresholds={low:[0.35,60],medium:[0.18,30],high:[0.08,15]},t=thresholds[cfg.sensitivity];
s.hits=(delta>t[0]||rotation>t[1])?s.hits+1:0;
if(s.hits>=2){s.hits=0;s.signal('motion');}};
s.sample=function(){s.emit('telemetry',{battery:Puck.getBatteryPercentage(),temperature:Puck.getTemperature(),light:Puck.light()});};
s.stop=function(){stopPuck(s);};
s.last=getTime()-cfg.cooldownSeconds+2;
if(cfg.motionEnabled&&typeof Puck.accelOn==='function'){try{Puck.accelOn(12.5);Puck.on('accel',s.accel);s.motion=true;}catch(e){}}
s.watch=setWatch(function(){s.signal('button');},BTN,{repeat:true,edge:'rising',debounce:50});
NRF.on('disconnect',s.stop);
s.timer=setInterval(s.sample,60000);
s.emit('ready',{motion:s.motion,firmware:process.env.VERSION});s.sample();
})()\n`.replace(/\n(?!$)/g, "");
}

module.exports = { puckProgram };
