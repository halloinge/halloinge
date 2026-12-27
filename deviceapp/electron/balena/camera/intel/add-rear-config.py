"""Extend a generated Dell front profile with the tested 0BA801T3 rear module."""
from pathlib import Path
import hashlib
import shutil
import sys
import xml.etree.ElementTree as ET

if len(sys.argv) != 4:
    raise SystemExit('Usage: add-rear-config.py <Intel HAL config/linux/ipu6ep> <Dell x64 directory> <existing config directory>')
base, win, target = map(Path, sys.argv[1:])
aiqb = win / 'OV8856_0BA801T3_TGL.aiqb'
if hashlib.sha256(aiqb.read_bytes()).hexdigest() != '97cf438cce81b3228ac7e0b3a764788c10ebfb610fa042bbbd7dcd0a833ecd00':
    raise SystemExit('Dell FFKRK A02 rear profile checksum mismatch')
if (target / 'sensors/ov8856-uf.xml').exists():
    raise SystemExit('Rear profile already exists')
common = ET.parse(target / 'libcamhal_profile.xml')
common.find('.//availableSensors').set('value', 'ov5675-uf-6,ov8856-uf-1')
profile = ET.parse(base / 'sensors/ov8856-uf.xml')
sensor = profile.find('Sensor')
sensor.set('description', 'Dell OV8856 0BA801T3 rear camera with DW9714 autofocus')
for cfg in list(sensor.findall('MediaCtlConfig')):
    if cfg.get('mediaCfg') != '1':
        sensor.remove(cfg)
# The mainline receiver needs the sensor width, not Intel's padded buffer width.
# The driver still aligns bytesperline independently.
for el in sensor.iter():
    for key, value in list(el.attrib.items()):
        el.set(key, value.replace('3296', '3280'))
for name, value in {
    'supportedStreamConfig': 'V4L2_PIX_FMT_NV12,1920x1080,0,0,V4L2_PIX_FMT_NV12,1280x720,0,0',
    'supportedTuningConfig': 'NORMAL,VIDEO,OV8856_0BA801T3_TGL,STILL_CAPTURE,VIDEO,OV8856_0BA801T3_TGL',
    'pSysFormat': 'V4L2_PIX_FMT_NV12',
    'enableAiqd': 'false',
    'yuvColorRangeMode': 'reduced',
}.items():
    sensor.find('.//' + name).set('value', value)
# Module-specific Dell tuning is available; a separate NVM provider is not.
sensor.remove(sensor.find('nvmDeviceInfo'))
graph = ET.parse(base / 'gcss/graph_settings_ov8856.xml')
graph.find('sensor_modes').set('csi_port', '1')
for setting in list(graph.findall('settings')):
    output = setting.find('video0')
    if (output is None or (output.get('width'), output.get('height')) not in [('1920', '1080'), ('1280', '720')]
            or setting.get('dvs') != '0' or setting.get('active_outputs') != '1'):
        graph.getroot().remove(setting)
# Match NV12 allocation and the actual PSYS output; the stock graph emits YUYV.
for el in graph.iter():
    for key, value in list(el.attrib.items()):
        if value == 'YUV422_8_P64':
            el.set(key, 'YUV420_8_SP')
profile.write(target / 'sensors/ov8856-uf.xml', encoding='utf-8', xml_declaration=True)
graph.write(target / 'gcss/graph_settings_ov8856.xml', encoding='utf-8', xml_declaration=True)
shutil.copy2(aiqb, target / aiqb.name)
common.write(target / 'libcamhal_profile.xml', encoding='utf-8', xml_declaration=True)
print('Added Dell OV8856 rear profile on CSI-1 with DW9714 autofocus.')
