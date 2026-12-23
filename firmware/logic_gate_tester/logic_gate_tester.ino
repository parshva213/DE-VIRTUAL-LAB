#include <string.h>
#include <stdint.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// =====================================
// OLED DISPLAY (0.96" SSD1306, 128x64, I2C)
// Wiring: VCC -> 5V, GND -> GND
// SDA -> A4, SCL -> A5
// =====================================

const uint8_t SCREEN_WIDTH  = 128;
const uint8_t SCREEN_HEIGHT = 64;
const uint8_t OLED_ADDR     = 0x3C;

Adafruit_SSD1306 display(
  SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1
);

bool oledOk = false;

// =====================================
// IC PIN CONNECTIONS
// =====================================

const uint8_t P8_DRIVE  = A1;
const uint8_t P8_READ   = 4;   // D4

const uint8_t P9_DRIVE  = A2;

const uint8_t P10_DRIVE = A3;
const uint8_t P10_READ  = 2;   // D2

const uint8_t P11_BIAS  = 5;   // D5 -> IC pin 11

const uint16_t SETTLE_MS = 5;

// =====================================
// PIN CONTROL
// =====================================

void hiZ(uint8_t pin) {
  pinMode(pin, INPUT);
  digitalWrite(pin, LOW);
}

void driveHard(uint8_t pin, bool level) {
  digitalWrite(pin, level ? HIGH : LOW);
  pinMode(pin, OUTPUT);
}

void idleAll() {
  hiZ(P8_DRIVE);
  hiZ(P10_DRIVE);

  pinMode(P9_DRIVE, INPUT_PULLUP);
  pinMode(P8_READ, INPUT_PULLUP);
  pinMode(P10_READ, INPUT_PULLUP);

  // Internal pull-up for U74HC04L
  // Never configure this pin as OUTPUT.
  pinMode(P11_BIAS, INPUT_PULLUP);
}

// =====================================
// TEST 1: NOT GATE (U74HC04L)
// =====================================

void testNOT(char *pattern, char *pin10Pat) {
  idleAll();

  // U74HC04L:
  // Pin 9  = Input
  // Pin 8  = Output
  // Pin 11 = Input
  // Pin 10 = Output

  // Only drive pin 9.
  // Leave pins 8 and 10 as inputs on Arduino.

  for (uint8_t i = 0; i < 4; i++) {

    driveHard(P9_DRIVE, i & 1);

    delay(SETTLE_MS);

    pattern[i] =
      digitalRead(P8_READ) ? '1' : '0';

    pin10Pat[i] =
      digitalRead(P10_READ) ? '1' : '0';
  }

  pattern[4] = '\0';
  pin10Pat[4] = '\0';

  idleAll();
}

// =====================================
// FOUR-COMBINATION TEST
// 00, 01, 10, 11
// =====================================

void runTable(uint8_t lsbPin,
              uint8_t msbPin,
              uint8_t readPin,
              char *pattern) {

  idleAll();

  pinMode(readPin, INPUT_PULLUP);

  for (uint8_t v = 0; v < 4; v++) {

    driveHard(lsbPin, v & 1);
    driveHard(msbPin, v & 2);

    delay(SETTLE_MS);

    pattern[v] =
      digitalRead(readPin) ? '1' : '0';
  }

  pattern[4] = '\0';

  idleAll();
}

// =====================================
// TEST 2: NOR GATE
// =====================================

void testD2(char *pattern) {
  runTable(
    P8_DRIVE,
    P9_DRIVE,
    P10_READ,
    pattern
  );
}

// =====================================
// TEST 3: AND, OR, NAND, XOR
// =====================================

void testD4(char *pattern) {
  runTable(
    P9_DRIVE,
    P10_DRIVE,
    P8_READ,
    pattern
  );
}

// =====================================
// OLED HELPERS
// =====================================

const char *chipFor(const char *gate) {

  if (!strcmp(gate, "AND"))
    return "74HC08";

  if (!strcmp(gate, "OR"))
    return "74HC32";

  if (!strcmp(gate, "NAND"))
    return "74HC00";

  if (!strcmp(gate, "XOR"))
    return "74HC86";

  if (!strcmp(gate, "NOR"))
    return "74LS02";

  if (!strcmp(gate, "NOT"))
    return "U74HC04L";

  return "";
}

// =====================================
// CENTER TEXT ON OLED
// =====================================

void drawCentered(const char *text,
                  uint8_t size,
                  int16_t y) {

  display.setTextSize(size);

  int16_t w = strlen(text) * 6 * size;

  display.setCursor(
    (SCREEN_WIDTH - w) / 2, y
  );

  display.print(text);
}

// =====================================
// STARTUP SCREEN
// =====================================

void showSplash() {

  if (!oledOk) return;

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  drawCentered("LOGIC GATE", 2, 8);
  drawCentered("TESTER", 2, 28);
  drawCentered("Checking IC...", 1, 54);

  display.display();
}

// =====================================
// DISPLAY DETECTED GATE
// =====================================

void showResult(const char *gate,
                const char *signature) {

  bool known = strcmp(gate, "UNKNOWN") != 0;

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  // Header

  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print(F("GATE TESTER"));

  // Truth-table signature

  display.setCursor(
    SCREEN_WIDTH - 6 * strlen(signature),
    0
  );

  display.print(signature);

  // Horizontal separator

  display.drawFastHLine(
    0, 11, SCREEN_WIDTH, SSD1306_WHITE
  );

  if (known) {

    // Gate name

    drawCentered(gate, 3, 16);

    // IC number

    drawCentered(chipFor(gate), 2, 46);

  } else {

    drawCentered("UNKNOWN", 2, 20);

    drawCentered("Check IC / wiring", 1, 46);
  }

  display.display();
}

// =====================================
// SETUP
// =====================================

void setup() {

  Serial.begin(9600);

  idleAll();

  Serial.println(F("Arduino Logic IC Tester"));
  Serial.println(F("Testing Started"));

  // Initialize OLED

  Wire.begin();

  Wire.beginTransmission(OLED_ADDR);

  bool found = (Wire.endTransmission() == 0);

  oledOk = found &&
           display.begin(
             SSD1306_SWITCHCAPVCC,
             OLED_ADDR
           );

  Serial.println(
    oledOk
      ? F("OLED ready")
      : F("OLED not found - continuing without it")
  );

  showSplash();

  delay(1200);
}

// =====================================
// MAIN DETECTION
// =====================================

void loop() {

  char notPat[5]   = "----";
  char pin10Pat[5] = "----";
  char d2Pat[5]    = "----";
  char d4Pat[5]    = "----";

  bool d2Tested = false;
  bool d4Tested = false;

  const char *gate = "UNKNOWN";
  const char *signature = "----";

  // =====================================
  // INITIAL PIN CHECK
  // =====================================

  testNOT(notPat, pin10Pat);

  // =====================================
  // CHECK 1: NOT GATE
  // IC: U74HC04L
  // =====================================

  if (!strcmp(notPat, "1010") &&
      !strcmp(pin10Pat, "0000")) {

    gate = "NOT";
    signature = notPat;
  }

  // =====================================
  // CHECK 2: NOR GATE
  // IC: 74LS02
  // =====================================

  else if (!strcmp(notPat, "1111") &&
           !strcmp(pin10Pat, "0000")) {

    testD2(d2Pat);

    d2Tested = true;

    if (!strcmp(d2Pat, "1000")) {

      gate = "NOR";
      signature = d2Pat;
    }
  }

  // =====================================
  // CHECK 3: AND, OR, NAND, XOR
  // =====================================

  else if (!strcmp(pin10Pat, "1111") &&
           (!strcmp(notPat, "0101") ||
            !strcmp(notPat, "1111") ||
            !strcmp(notPat, "1010"))) {

    testD4(d4Pat);

    d4Tested = true;

    // AND GATE

    if (!strcmp(d4Pat, "0001")) {

      gate = "AND";
      signature = d4Pat;
    }

    // OR GATE

    else if (!strcmp(d4Pat, "0111")) {

      gate = "OR";
      signature = d4Pat;
    }

    // NAND GATE

    else if (!strcmp(d4Pat, "1110")) {

      gate = "NAND";
      signature = d4Pat;
    }

    // XOR GATE

    else if (!strcmp(d4Pat, "0110")) {

      gate = "XOR";
      signature = d4Pat;
    }
  }

  // =====================================
  // OLED UPDATE WITHOUT FLICKERING
  // =====================================

  static char lastGate[8] = "";
  static char lastSig[5]  = "";

  if (oledOk &&
      (strcmp(gate, lastGate) != 0 ||
       strcmp(signature, lastSig) != 0)) {

    showResult(gate, signature);

    strncpy(
      lastGate,
      gate,
      sizeof(lastGate) - 1
    );

    strncpy(
      lastSig,
      signature,
      sizeof(lastSig) - 1
    );
  }

  // =====================================
  // SERIAL MONITOR OUTPUT
  // =====================================

  Serial.println();

  Serial.println(
    F("================================")
  );

  Serial.print(F("NOT check (D4): "));
  Serial.println(notPat);

  Serial.print(F("Pin 10 check (D2): "));
  Serial.println(pin10Pat);

  Serial.print(F("D2 pattern: "));

  if (d2Tested)
    Serial.println(d2Pat);
  else
    Serial.println(F("NOT TESTED"));

  Serial.print(F("D4 pattern: "));

  if (d4Tested)
    Serial.println(d4Pat);
  else
    Serial.println(F("NOT TESTED"));

  Serial.print(F("Signature: "));
  Serial.println(signature);

  Serial.print(F("IC Number: "));
  Serial.println(chipFor(gate));

  // Keep this exact prefix for Flask

  Serial.print(F("Gate detected: "));
  Serial.println(gate);

  Serial.println(
    F("================================")
  );

  delay(1000);
}