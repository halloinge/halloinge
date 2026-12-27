"""Add the tested OV8856/0BA801T3 supplies to the existing Dell 7320 board data."""
from pathlib import Path
import sys
p = Path(sys.argv[1])
s = p.read_text()
for rail, supply, device in [
    ('core', 'dvdd', 'i2c-OVTI8856:00'),
    ('ana', 'avdd', 'i2c-OVTI8856:00'),
    ('vcm', 'vcc', 'i2c-OVTI8856:00-VCM'),
]:
    name = f'dell_7320_detachable_{rail}_consumer_supplies'
    marker = f'static const struct regulator_init_data dell_7320_detachable_{rail}_reg_init_data = {{'
    assert s.count(marker) == 1
    start = s.index(marker)
    end = s.index('\n};', start)
    s = s[:end] + f'\n\t.num_consumer_supplies = ARRAY_SIZE({name}),\n\t.consumer_supplies = {name},' + s[end:]
    s = s.replace(marker, f'static struct regulator_consumer_supply {name}[] = {{\n\tREGULATOR_SUPPLY("{supply}", "{device}"),\n}};\n\n' + marker)
marker = 'static struct regulator_consumer_supply dell_7320_detachable_vsio_consumer_supplies[] = {'
assert s.count(marker) == 1
s = s.replace(marker, marker + '\n\tREGULATOR_SUPPLY("dovdd", "i2c-OVTI8856:00"),')
marker = 'static const struct int3472_tps68470_board_data dell_7320_detachable_tps68470_board_data = {'
assert s.count(marker) == 1
s = s.replace(marker, '''static struct gpiod_lookup_table dell_7320_detachable_rear_gpios = {
\t.dev_id = "i2c-OVTI8856:00",
\t.table = {
\t\tGPIO_LOOKUP("tps68470-gpio", 9, "reset", GPIO_ACTIVE_LOW),
\t\tGPIO_LOOKUP("tps68470-gpio", 7, "powerdown", GPIO_ACTIVE_LOW),
\t\t{ }
\t}
};

''' + marker)
start = s.index(marker)
end = s.index('\n};', start)
block = s[start:end].replace('.n_gpiod_lookups = 1', '.n_gpiod_lookups = 2').replace('&dell_7320_detachable_gpios,', '&dell_7320_detachable_gpios,\n\t\t&dell_7320_detachable_rear_gpios,')
s = s[:start] + block + s[end:]
p.write_text(s)
