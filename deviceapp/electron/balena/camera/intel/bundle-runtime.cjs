const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const source='/opt/omat-intel-camera';
const output=process.argv[2];
if(!output)throw Error('Pass a new output directory');
if(fs.existsSync(output))throw Error('Output exists');
fs.mkdirSync(output+'/lib/gstreamer-1.0',{recursive:true});
fs.mkdirSync(output+'/lib/libcamhal/plugins',{recursive:true});
fs.mkdirSync(output+'/runtime/lib',{recursive:true});
fs.mkdirSync(output+'/runtime/bin',{recursive:true});
const roots=[];
function copy(src,dst){fs.copyFileSync(src,dst);roots.push(src);}
for(const name of fs.readdirSync(source+'/lib')){
 if(/\.so(?:\.|$)/.test(name))copy(source+'/lib/'+name,output+'/lib/'+name);
}
copy(source+'/lib/libcamhal/plugins/ipu6.so',output+'/lib/libcamhal/plugins/ipu6.so');
copy(source+'/lib/gstreamer-1.0/libgsticamerasrc.so',output+'/lib/gstreamer-1.0/libgsticamerasrc.so');
for(const name of ['libgstcoreelements.so','libgstvideoconvertscale.so','libgstvideotestsrc.so']){
 copy('/usr/lib/x86_64-linux-gnu/gstreamer-1.0/'+name,output+'/lib/gstreamer-1.0/'+name);
}
copy('/usr/bin/gst-launch-1.0',output+'/runtime/bin/gst-launch-1.0');
copy('/usr/bin/gst-inspect-1.0',output+'/runtime/bin/gst-inspect-1.0');
const deps=new Set();
for(const root of roots){
 const listing=execFileSync('ldd',[root],{env:{...process.env,LD_LIBRARY_PATH:source+'/lib'},encoding:'utf8'});
 if(listing.includes('not found'))throw Error(listing);
 for(const line of listing.split('\n')){
  const match=line.match(/(?:=>\s+|^\s*)(\/\S+)\s+\(/);
  if(match&&!match[1].startsWith(source+'/'))deps.add(match[1]);
 }
}
for(const dep of deps)fs.copyFileSync(dep,output+'/runtime/lib/'+path.basename(dep));
fs.mkdirSync(output+'/licenses/system',{recursive:true});
for(const library of [...roots,...deps]){
 if(library.startsWith(source+'/'))continue;
 let owners='';
 for(const file of [library,fs.realpathSync(library)]){
  try{owners=execFileSync('dpkg-query',['-S',file],{encoding:'utf8',stdio:['ignore','pipe','ignore']});break;}catch{
   // Try the resolved library path when the symlink has no package owner.
  }
 }
 for(const line of owners.trim().split('\n')){
  const name=line.split(': ')[0].replace(/:amd64$/,'');
  const copyright='/usr/share/doc/'+name+'/copyright';
  if(name&&fs.existsSync(copyright))fs.copyFileSync(copyright,output+'/licenses/system/'+name+'.copyright');
 }
}
for(const name of fs.readdirSync('/usr/share/common-licenses')){
 const file='/usr/share/common-licenses/'+name;
 if(fs.statSync(file).isFile())fs.copyFileSync(file,output+'/licenses/system/'+name);
}
const packages=execFileSync('dpkg-query',['-W','-f=${Package}\t${Version}\n'],{encoding:'utf8'});
fs.writeFileSync(output+'/runtime-packages.txt',packages);
for(const name of ['gst-launch-1.0','gst-inspect-1.0'])fs.chmodSync(output+'/runtime/bin/'+name,0o755);
fs.chmodSync(output+'/runtime/lib/ld-linux-x86-64.so.2',0o755);
console.log(JSON.stringify({output,libraries:deps.size}));
