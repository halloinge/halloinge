from pathlib import Path
import copy
import sys
import hashlib
import shutil
import xml.etree.ElementTree as ET

if len(sys.argv) != 4:
    raise SystemExit('Usage: create-config.py <Intel HAL config/linux/ipu6> <extracted Dell x64 directory> <new config directory>')
base, win, p = map(Path, sys.argv[1:])
for name, expected in {
    'OV5678_0BF501T3_TGL.aiqb': 'a6f724e0e77eb5adaad7e9a556799ef20f84ef89781b3381af52d726ea19f389',
    'graph_settings_OV5678_0BF501T3_TGL.xml': '6f25ca095c12391509fecae381f5f840f0592bb198cf83c8caf13f2bb2eed498',
}.items():
    if hashlib.sha256((win/name).read_bytes()).hexdigest() != expected:
        raise SystemExit('Dell FFKRK A02 profile checksum mismatch: ' + name)
p.mkdir(parents=True, exist_ok=False)
(p/'sensors').mkdir(exist_ok=True)
(p/'gcss').mkdir(exist_ok=True)
common = ET.parse(base/'libcamhal_profile.xml')
common.find('.//availableSensors').set('value', 'ov5675-uf-6')
common.write(p/'libcamhal_profile.xml', encoding='utf-8', xml_declaration=True)
profile = ET.parse(base/'sensors/hm11b1-uf.xml')
sensor = profile.find('Sensor')
sensor.set('name','ov5675-uf')
sensor.set('description','Dell OV5678 RGB-IR via ov5675 driver, experimental Intel ISP')
for cfg in list(sensor.findall('MediaCtlConfig')):
    if cfg.get('mediaCfg') != '1': sensor.remove(cfg)
for el in sensor.iter():
    for key,value in list(el.attrib.items()):
        value = value.replace('hm11b1', 'ov5675').replace('SGRBG10', 'SGBRG10')
        if key in ('width','outputWidth') and value in ('1292','1312'): value='2592'
        if key in ('height','outputHeight') and value == '800': value='1944'
        el.set(key,value)
settings = {
    'supportedStreamConfig':'V4L2_PIX_FMT_NV12,1920x1080,0,0,V4L2_PIX_FMT_NV12,1280x720,0,0',
    'supportedAeExposureTimeRange':'AUTO,67,33600',
    'supportedAeGainRange':'AUTO,0,24',
    'supportedTuningConfig':'NORMAL,VIDEO,OV5678_0BF501T3_TGL,STILL_CAPTURE,VIDEO,OV5678_0BF501T3_TGL',
    'supportedISysSizes':'2592x1944',
    'pSysFormat':'V4L2_PIX_FMT_NV12',
    'graphSettingsFile':'graph_settings_OV5678_0BF501T3_TGL.xml',
    'enableAiqd':'false',
}
for name,value in settings.items(): sensor.find('.//'+name).set('value',value)
profile.write(p/'sensors/ov5675-uf.xml',encoding='utf-8',xml_declaration=True)
shutil.copy2(win/'OV5678_0BF501T3_TGL.aiqb', p/'OV5678_0BF501T3_TGL.aiqb')
graph = ET.parse(win/'graph_settings_OV5678_0BF501T3_TGL.xml')
graph.find('sensor_modes').set('sensor_name','ov5675')
graph.find('sensor_modes').set('csi_port','6')
for setting in list(graph.findall('settings')):
    out=setting.find('video0')
    if (out is None or (out.get('width'),out.get('height')) not in [('1920','1080'),('1280','720')]
        or setting.get('dvs')!='0' or setting.get('active_outputs')!='1'):
        graph.getroot().remove(setting)
for out in graph.findall('.//csi_be/output'): out.set('format','GB10')
graph.write(p/'gcss/graph_settings_OV5678_0BF501T3_TGL.xml',encoding='utf-8',xml_declaration=True)
# Retain the original Dell node geometry. Intel still supplies these nodes, but
# its current descriptor only connects a different RGB-IR graph (100204).
descriptor=ET.parse(base/'gcss/graph_descriptor.xml')
graphs=next(el for el in descriptor.iter() if any(c.tag=='graph' for c in el))
template=next(el for el in graphs if el.get('id')=='100204')
new=copy.deepcopy(template)
new.set('id','100004')
new.set('processing','yuv')
new.set('name','Dell OV5678 RGB-IR YUV path (experimental)')
for el in new.iter():
    for key,value in list(el.attrib.items()):
        el.set(key,value.replace('isa_lb_rgbir_video_bayer','isa_lb_ir_video').replace('post_gdc_video_bayer','post_gdc_video'))
graphs.append(new)
descriptor.write(p/'gcss/graph_descriptor.xml',encoding='utf-8',xml_declaration=True)
policy=ET.parse(base/'psys_policy_profiles.xml')
new=copy.deepcopy(policy.find("graph[@id='100204']"))
new.set('id','100004')
for el in new.iter():
    for key,value in list(el.attrib.items()):
        el.set(key,value.replace('isa_lb_rgbir_video_bayer','isa_lb_ir_video').replace('post_gdc_video_bayer','post_gdc_video'))
policy.getroot().append(new)
policy.write(p/'psys_policy_profiles.xml',encoding='utf-8',xml_declaration=True)
print('Created Dell OV5678 profile for the tested CSI-6 configuration.')
