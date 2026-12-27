// Classic Arduino Uno R3. Only for the six working DIP-14 parts below.
// Disconnect power before changing chips. No short-circuit protection.
// IC pins 1..6 -> D2..D7, 7 -> GND, 8..12 -> D8..D12,
// 13 -> A0, 14 -> 5V. OLED SDA A4, SCL A5 (5V-compatible module).
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 oled(128,64,&Wire,-1);
const byte io[] = {0,2,3,4,5,6,7,0,8,9,10,11,12,A0};
const uint16_t pairIn = bit(5)|bit(9);
const uint16_t middle = bit(6)|bit(8);
const uint16_t quad = bit(3)|middle|bit(11);
const uint16_t inv = bit(2)|bit(4)|middle|bit(10)|bit(12);
const uint16_t norOut = bit(1)|bit(4)|bit(10)|bit(13);

// Only drive LOW. For HIGH, release the line to the Uno's weak pull-up.
void setLow(byte p, bool low) {
  if (low) {
    digitalWrite(io[p],LOW);
    pinMode(io[p],OUTPUT);
  } else pinMode(io[p],INPUT_PULLUP);
}

uint16_t samplePins() {
  delayMicroseconds(150);
  uint16_t mask = 0;
  for(byte p=1;p<=13;p++)
    if(p!=7 && digitalRead(io[p])==LOW) mask |= bit(p);
  return mask;
}

byte detectChip() {
  uint16_t a = samplePins();
  if(a!=0 && a!=quad && a!=inv && a!=norOut) return 0;
  setLow(5,true);
  setLow(9,true);
  uint16_t b = samplePins();
  setLow(5,false);
  setLow(9,false);
  if(samplePins()!=a) return 0;
  if(a==inv && b==(pairIn|(inv ^ middle))) return 4;
  if(a==norOut && b==(pairIn|norOut)) return 5;
  if(a==0 && b==(pairIn|middle)) return 1;

  // Only OR / empty or NAND / XOR signatures can reach the pin 4 test.
  bool orCandidate = a==0 && b==pairIn;
  bool inverted = a==quad && b==(pairIn|(quad ^ middle));
  if(!orCandidate && !inverted) return 0;
  setLow(4,true);
  uint16_t c = samplePins();
  setLow(5,true);
  uint16_t d = samplePins();
  setLow(5,false);
  setLow(4,false);
  if(samplePins()!=a) return 0;
  if(orCandidate && c==bit(4) && d==(bit(4)|bit(5)|bit(6))) return 2;
  if(inverted && c==(bit(4)|(quad ^ bit(6)))) {
    if(d==(c|bit(5))) return 3;
    if(d==(c|bit(5)|bit(6))) return 6;
  }
  return 0;
}

const unsigned long intervalMs = 5000UL;
unsigned long lastScan;
bool displayReady = false;
unsigned long scans = 0;

void scanIC() {
  ++scans;
  byte id = detectChip();
  for(byte i=0;i<4 && id;i++) if(detectChip()!=id) id=0;
  const char *names[]={"No match","74HC08","74HC32","74HC00","U74HC04L","U74HC02L","74HC86"};
  const char *gates[]={"Check IC / wires","AND","OR","NAND","NOT","NOR","XOR"};
  // Reference signatures for Flask, not additional electrical measurements.
  // Two-input order 00,01,10,11. NOT uses 0,1,0,1.
  const char *signatures[]={"----","0001","0111","1110","1010","1000","0110"};
  Serial.println(F("================================"));
  Serial.print(F("Scan: "));
  Serial.println(scans);
  Serial.print(F("Signature: "));
  Serial.println(signatures[id]);
  Serial.print(F("IC Number: "));
  Serial.println(id ? names[id] : "UNKNOWN");
  // Flask reads this exact prefix on every scan, including repeated results.
  Serial.print(F("Gate detected: "));
  Serial.println(id ? gates[id] : "UNKNOWN");
  Serial.println(F("================================"));
  if(!displayReady) return;
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1);
  oled.setCursor(0,0);
  oled.print(F("IC SCAN #"));
  oled.print(scans);
  oled.setTextSize(2);
  oled.setCursor(0,13);
  oled.print(names[id]);
  if(!id) oled.setTextSize(1);
  oled.setCursor(0,33);
  oled.print(gates[id]);
  oled.setTextSize(1);
  oled.setCursor(0,55);
  oled.print(F("Power off to swap"));
  oled.display();
}

void initDisplay() {
  Wire.begin();
  byte addr=0x3C;
  Wire.beginTransmission(addr);
  if(Wire.endTransmission()!=0) {
    addr=0x3D;
    Wire.beginTransmission(addr);
    if(Wire.endTransmission()!=0) {
      Serial.println(F("OLED not found"));
      return;
    }
  }
  displayReady = oled.begin(SSD1306_SWITCHCAPVCC,addr);
}

void setup() {
  for(byte p=1;p<=13;p++) if(p!=7) setLow(p,false);
  Serial.begin(9600);
  delay(20);
  initDisplay();
  lastScan = millis();
  scanIC();
}

void loop() {
  unsigned long now = millis();
  if(now - lastScan >= intervalMs) {
    lastScan = now;
    scanIC();
  }
}

