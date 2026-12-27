#!/usr/bin/env python3
"""Compile regression cases against the actual patched metering/statistics code.

Only the surrounding libcamera plumbing is stubbed. Reading the patched
functions avoids maintaining a second copy of their arithmetic in the test.
Run with a patched libcamera source directory and a C++17 compiler available.
"""
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(sys.argv[1])
stats = (root / 'src/libcamera/software_isp/swstats_cpu.cpp').read_text()
agc = (root / 'src/ipa/simple/algorithms/agc.cpp').read_text()
debayer = (root / 'src/libcamera/software_isp/debayer_cpu.cpp').read_text()


def block(text, start):
    opening = text.index('{', start)
    depth = 1
    for i in range(opening + 1, len(text)):
        depth += (text[i] == '{') - (text[i] == '}')
        if depth == 0:
            return text[start:i + 1]
    raise ValueError('Unterminated source block')


macros = stats[stats.index('#define SWSTATS_START_LINE_STATS'):stats.index('void SwStatsCpu::statsBGGR8Line0')]
functions = '\n'.join(block(stats, stats.index('void SwStatsCpu::' + name)) for name in (
    'statsBGGR8Line0', 'statsBGGR10Line0', 'statsBGGR12Line0',
    'statsBGGR10PLine0', 'statsGBRG10PLine0'))
meter = block(agc, agc.index('if (targetMean_ > 0.0)'))
source = r'''
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <numeric>
#define LOG(...) if (false) std::cerr
struct RGB {
 uint64_t v[3] = {};
 uint64_t &r() { return v[0]; }
 uint64_t &g() { return v[1]; }
 uint64_t &b() { return v[2]; }
};
struct SwIspStats { static constexpr unsigned kYHistogramSize = 64; };
struct SwStatsCpu {
 struct { unsigned x = 0, width = 16; } window_;
 struct { RGB sum_; std::array<uint32_t, 64> yHistogram = {}, rgbMaxHistogram = {}; } stats_;
 bool swapLines_ = false;
 struct {float red=1,green=1,blue=1;float r()const{return red;}float g()const{return green;}float b()const{return blue;}} exposureGains_;
 float exposureBlackLevel_ = 16;
 void statsBGGR8Line0(const uint8_t *[]);
 void statsBGGR10Line0(const uint8_t *[]);
 void statsBGGR12Line0(const uint8_t *[]);
 void statsBGGR10PLine0(const uint8_t *[]);
 void statsGBRG10PLine0(const uint8_t *[]);
};
constexpr unsigned kRedYMul = 77, kGreenYMul = 150, kBlueYMul = 29;
'''
source += block(debayer, debayer.index('static inline float highlightScale')) + '\n'
source += macros + functions
source += r'''
constexpr float kExposureOptimal = 2.5;
void meter(const std::array<uint32_t, 64> &histogram, float &exposureMSV, const std::array<uint32_t, 64> *peaks = nullptr, double highlightQuantile_ = 0.98, double highlightTarget_ = 0.72) {
 struct { std::array<uint32_t, 64> rgbMaxHistogram; } storage{peaks ? *peaks : histogram};
 const auto *stats = &storage;
 const double targetMean_ = 0.22;
 struct { struct { struct { uint8_t level = 16; } blc; } activeState; } context;
'''+meter+'\n}\n'
source += r'''
int main() {
 // The actual RGB shoulder leaves midtones unchanged and compresses highlights
 // monotonically, with a shared scale that preserves channel ratios.
 assert(highlightScale(-10,255)==1);
 assert(highlightScale(100,255)==1);
 const float knee=0.70f*255;
 assert(std::abs(highlightScale(knee,255)-1)<1e-6);
 assert(std::abs(highlightScale(knee+0.001f,255)-1)<1e-6);
 float previous=0;
 for (float peak=1;peak<10000;peak+=1) {
  float scale=highlightScale(peak,255), output=peak*scale;
  assert(std::isfinite(output) && output<=255 && output>=previous);
  assert(scale>0 && scale<=1);
  assert(std::abs((peak*0.6f*scale)/output-0.6f)<1e-6);
  previous=output;
 }
 // Equal 8/10/12-bit scenes must produce identical AWB gains after BLC.
 for (unsigned div : {1u, 4u, 16u}) {
  SwStatsCpu s;
  std::array<uint8_t, 32> a8{}, b8{};
  std::array<uint16_t, 32> a16{}, b16{};
  for (unsigned x = 0; x < 32; x++) {
   a8[x] = x % 2 ? 80 : 64; b8[x] = x % 2 ? 48 : 80;
   a16[x] = a8[x] * div; b16[x] = b8[x] * div;
  }
  const uint8_t *rows[] = {nullptr,
   div == 1 ? a8.data() : reinterpret_cast<uint8_t *>(a16.data()),
   div == 1 ? b8.data() : reinterpret_cast<uint8_t *>(b16.data())};
  if (div == 1) s.statsBGGR8Line0(rows);
  else if (div == 4) s.statsBGGR10Line0(rows);
  else s.statsBGGR12Line0(rows);
  assert(s.stats_.sum_.r() == 4 * 48);
  assert(s.stats_.sum_.g() == 4 * 80);
  assert(s.stats_.sum_.b() == 4 * 64);
  assert(s.stats_.rgbMaxHistogram[80/4] == 4);
  double redGain = double(s.stats_.sum_.g() - 4*16)/(s.stats_.sum_.r() - 4*16);
  assert(redGain == 2.0);
 }
 // Sum first: preserve fractional 10-bit signal instead of rounding each pixel.
 SwStatsCpu fractional;
 std::array<uint16_t, 32> a{}, b{};
 for (unsigned x = 0; x < 32; x++) { a[x] = 320; b[x] = 320; }
 for (unsigned i = 0; i < 4; i++) b[i*4+1] = 192+i;
 const uint8_t *rows[] = {nullptr,reinterpret_cast<uint8_t *>(a.data()),reinterpret_cast<uint8_t *>(b.data())};
 fractional.statsBGGR10Line0(rows);
 assert(fractional.stats_.sum_.r() == 193);
 SwStatsCpu boosted;boosted.exposureGains_.red=4;
 boosted.statsBGGR10Line0(rows);
 assert(boosted.stats_.rgbMaxHistogram[36] == 4); // AWB amplification must affect exposure
 SwStatsCpu extreme;extreme.exposureGains_.red=1e12f;
 extreme.statsBGGR10Line0(rows);assert(extreme.stats_.rgbMaxHistogram[63]==4);
 // Actual AGC block: empty, dark, balanced, bright and highlight-heavy scenes.
 auto check = [](std::array<uint32_t, 64> h, float expected) {
  float msv = kExposureOptimal; meter(h, msv); assert(msv == expected);
 };
 std::array<uint32_t, 64> h{}; check(h, 2.5);
 h[0]=1000; check(h, 0.0);
 h={};h[8]=1000;check(h,0.0);
 h={};h[17]=1000;check(h,2.5);
 h={};h[48]=1000;check(h,5.0);
 h={};h[17]=990;h[63]=10;check(h,2.5); // tiny lamp doesn't darken room
 h={};h[8]=900;h[63]=100;check(h,5.0); // broad highlight overrides dark mean
 h={};h[8]=1000;
 std::array<uint32_t,64> peaks{};peaks[63]=1000;
 float msv=2.5;meter(h,msv,&peaks);assert(msv==5.0); // strong single channel
 h={};h[17]=990;h[63]=10;msv=2.5;meter(h,msv,nullptr,0.995,0.65);assert(msv==5.0);
 h={};h[17]=10000;h[63]=5;msv=2.5;meter(h,msv,nullptr,0.999,0.72);assert(msv==2.5);
 h={};h[17]=10000;h[63]=20;msv=2.5;meter(h,msv,nullptr,0.999,0.72);assert(msv==5.0);
 std::cout << "PASS: bit-depth/BLC balance, fractional precision, exposure and highlight shoulder\n";
}
'''
with tempfile.TemporaryDirectory(prefix='omat-colour-test-') as directory:
    directory = Path(directory)
    cpp = directory / 'test.cpp'
    cpp.write_text(source)
    binary = directory / 'test'
    subprocess.run(['c++', '-std=c++17', '-O2', '-Wall', '-Wextra', str(cpp), '-o', str(binary)], check=True)
    subprocess.run([str(binary)], check=True)
