import { BoardId, HardwareBoardSpec, HardwareComponentSpec } from '@shared/types';

export interface PresetQuiz {
  id: string;
  boardId: BoardId;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

// Coordinate convention for all boards:
// Board sits flat in the X-Z plane when unrotated, with front facing +Y and rear facing -Y.
// 1 Three.js unit = 10 mm.

function buildUnoDigitalPins(): HardwareComponentSpec[] {
  // Top header from right to left (D0 at right, SCL at left)
  const defs: Array<{
    id: string;
    label: string;
    pin: string;
    x: number;
    desc: string;
    fn: string;
    ex: string[];
  }> = [
    {
      id: 'uno-d0',
      label: 'D0 (RX)',
      pin: 'D0 / RX',
      x: 2.65,
      desc: 'Hardware UART Serial Receive pin connected via 1kΩ resistor to the ATmega16U2 USB bridge.',
      fn: 'Serial UART RX / Digital I/O',
      ex: ['Serial.begin(9600) data reception', 'Bluetooth HC-05 TX -> Uno RX'],
    },
    {
      id: 'uno-d1',
      label: 'D1 (TX)',
      pin: 'D1 / TX',
      x: 2.4,
      desc: 'Hardware UART Serial Transmit pin used for USB Serial Monitor output and TTL serial comms.',
      fn: 'Serial UART TX / Digital I/O',
      ex: ['Serial.println("Sensor Ready")', 'Sending AT commands to GSM/GPS modules'],
    },
    {
      id: 'uno-d2',
      label: 'D2 (INT0)',
      pin: 'D2',
      x: 2.15,
      desc: 'Digital GPIO with External Hardware Interrupt INT0 for instant edge-triggered event detection.',
      fn: 'Digital I/O & External Interrupt INT0',
      ex: ['Rotary encoder pulse counting', 'Emergency stop button interrupt'],
    },
    {
      id: 'uno-d3',
      label: 'D3~ (PWM/INT1)',
      pin: 'D3~',
      x: 1.9,
      desc: '8-bit Hardware PWM output (~) and External Interrupt INT1 capable digital pin.',
      fn: 'PWM Output (~490 Hz) & Interrupt INT1',
      ex: ['analogWrite(3, 128) LED dimming', 'Ultrasonic Echo or motor speed control'],
    },
    {
      id: 'uno-d4',
      label: 'D4',
      pin: 'D4',
      x: 1.65,
      desc: 'General-purpose 5V CMOS/TTL digital input/output pin.',
      fn: 'Digital I/O (20 mA recommended)',
      ex: ['Reading tactile switches', 'SD card module Chip Select (CS)'],
    },
    {
      id: 'uno-d5',
      label: 'D5~ (PWM)',
      pin: 'D5~',
      x: 1.4,
      desc: 'Timer0 hardware PWM output (~980 Hz) and digital I/O pin.',
      fn: 'High-Frequency PWM Output & Digital I/O',
      ex: ['DC motor driver ENA speed control', 'RGB LED channel brightness'],
    },
    {
      id: 'uno-d6',
      label: 'D6~ (PWM)',
      pin: 'D6~',
      x: 1.15,
      desc: 'Timer0 hardware PWM output (~980 Hz) suitable for smooth analog-like output.',
      fn: 'PWM Output & Digital I/O',
      ex: ['Piezo buzzer tone() generation', 'Fan PWM speed control'],
    },
    {
      id: 'uno-d7',
      label: 'D7',
      pin: 'D7',
      x: 0.9,
      desc: 'Standard digital input/output pin with internal software pull-up resistor support.',
      fn: 'Digital I/O (INPUT_PULLUP capable)',
      ex: ['DHT11/DHT22 temperature sensor data line', 'Relay module trigger'],
    },
    {
      id: 'uno-d8',
      label: 'D8',
      pin: 'D8',
      x: 0.5,
      desc: 'First pin on PORTB; supports Timer1 Input Capture (ICP1) for precision pulse timing.',
      fn: 'Digital I/O & Timer1 Input Capture',
      ex: ['IR receiver decoding', 'LCD RS control line'],
    },
    {
      id: 'uno-d9',
      label: 'D9~ (PWM)',
      pin: 'D9~',
      x: 0.25,
      desc: 'Timer1 16-bit hardware PWM pin commonly used by the Servo library.',
      fn: 'PWM Output / Servo Control',
      ex: ['Servo.attach(9) robotic arm control', 'Dimming high-power MOSFET gate'],
    },
    {
      id: 'uno-d10',
      label: 'D10~ (SS/PWM)',
      pin: 'D10~ / SS',
      x: 0.0,
      desc: 'Hardware SPI Slave Select (SS) and Timer1 PWM output.',
      fn: 'SPI Chip Select & PWM Output',
      ex: ['SPI RFID RC522 SDA/SS', 'Ethernet/SD shield selection'],
    },
    {
      id: 'uno-d11',
      label: 'D11~ (MOSI)',
      pin: 'D11~ / MOSI',
      x: -0.25,
      desc: 'Hardware SPI Master-Out Slave-In (MOSI) data line plus Timer2 PWM capability.',
      fn: 'SPI MOSI & PWM Output',
      ex: ['Driving OLED/TFT SPI displays', 'Shift register 74HC595 data'],
    },
    {
      id: 'uno-d12',
      label: 'D12 (MISO)',
      pin: 'D12 / MISO',
      x: -0.5,
      desc: 'Hardware SPI Master-In Slave-Out (MISO) for receiving data from SPI peripherals.',
      fn: 'SPI MISO & Digital I/O',
      ex: ['Reading SD card sectors', 'SPI accelerometer sensor readback'],
    },
    {
      id: 'uno-d13',
      label: 'D13 (SCK/LED)',
      pin: 'D13 / SCK',
      x: -0.75,
      desc: 'Connected to the onboard amber "L" LED and serves as the SPI Serial Clock (SCK).',
      fn: 'SPI Clock, Onboard LED & Digital I/O',
      ex: ['Classic Blink sketch output', 'SPI clock synchronization'],
    },
    {
      id: 'uno-aref',
      label: 'AREF',
      pin: 'AREF',
      x: -1.25,
      desc: 'Analog Reference voltage input allowing custom upper voltage limits for the 10-bit ADC.',
      fn: 'External ADC Reference Voltage',
      ex: ['analogReference(EXTERNAL) for 3.3V precision sensors'],
    },
  ];

  return defs.map((d) => ({
    id: d.id,
    boardId: 'arduino-uno',
    name: `Digital Pin ${d.label}`,
    shortLabel: d.pin,
    pinNumber: d.pin,
    category: 'digital-pin',
    side: 'front',
    description: d.desc,
    primaryFunction: d.fn,
    voltageSpec: '5V Logic (40 mA max absolute, 20 mA recommended)',
    examples: d.ex,
    anchor: [d.x, 0.48, -2.28],
    badgeColor: '#38bdf8',
  }));
}

function buildUnoPowerAndAnalogPins(): HardwareComponentSpec[] {
  const powerDefs = [
    {
      id: 'uno-reset-pin',
      name: 'RESET Header Pin',
      pin: 'RESET',
      x: -0.15,
      desc: 'Active-LOW reset pin exposed on the power header for external reset circuits or shields.',
      fn: 'External Microcontroller Reset',
      volt: '5V Pull-up (Active LOW)',
      ex: ['Shield-mounted reset button', 'Watchdog reset line'],
    },
    {
      id: 'uno-3v3',
      name: '3.3V Regulated Output',
      pin: '3.3V',
      x: 0.1,
      desc: 'Low-current 3.3V supply generated by the onboard LP2985 LDO regulator.',
      fn: '3.3V Power Rail Output',
      volt: '3.3V DC (50 mA max)',
      ex: ['Powering BMP280 or I2C sensors', 'Logic level reference'],
    },
    {
      id: 'uno-5v',
      name: '5V Regulated Output',
      pin: '5V',
      x: 0.35,
      desc: 'Main regulated 5V bus fed either by USB or the onboard 5V regulator.',
      fn: 'Primary 5V Power Bus',
      volt: '5.0V DC (~450 mA USB / ~800 mA Barrel)',
      ex: ['Powering 16x2 LCDs & ultrasonic sensors', 'Breadboard 5V rail'],
    },
    {
      id: 'uno-gnd',
      name: 'Ground (GND)',
      pin: 'GND',
      x: 0.6,
      desc: 'Common zero-volt electrical reference shared across all sensors, actuators, and USB.',
      fn: 'Common Circuit Ground Reference',
      volt: '0V Reference',
      ex: ['Completing sensor & LED circuits', 'Common ground for external batteries'],
    },
    {
      id: 'uno-vin',
      name: 'VIN (Unregulated Input)',
      pin: 'VIN',
      x: 1.1,
      desc: 'Accepts external unregulated DC voltage directly into the onboard 5V regulator.',
      fn: 'External Unregulated Power Input',
      volt: '7V – 12V DC Recommended',
      ex: ['9V battery pack input', '12V robot chassis supply'],
    },
  ];

  const analogDefs = [
    { id: 'uno-a0', pin: 'A0', x: 1.48, desc: '10-bit ADC channel 0 (0–1023 resolution) and digital GPIO.', ex: ['Potentiometer analogRead(A0)', 'TMP36 analog temperature'] },
    { id: 'uno-a1', pin: 'A1', x: 1.73, desc: '10-bit ADC channel 1 for analog voltage sensing or digital I/O.', ex: ['LDR photoresistor voltage divider', 'Soil moisture sensor'] },
    { id: 'uno-a2', pin: 'A2', x: 1.98, desc: '10-bit ADC channel 2 multiplexed into the ATmega328P ADC.', ex: ['Joystick X-axis input', 'Current sensor ACS712'] },
    { id: 'uno-a3', pin: 'A3', x: 2.23, desc: '10-bit ADC channel 3 capable of analog sensing or digital GPIO.', ex: ['Joystick Y-axis input', 'Flex sensor'] },
    { id: 'uno-a4', pin: 'A4 / SDA', x: 2.48, desc: 'Analog input A4 shared with hardware I2C Serial Data (SDA).', ex: ['OLED SSD1306 I2C display', 'MPU6050 IMU data'] },
    { id: 'uno-a5', pin: 'A5 / SCL', x: 2.73, desc: 'Analog input A5 shared with hardware I2C Serial Clock (SCL).', ex: ['I2C clock bus for RTC DS3231', 'BME280 environmental sensor'] },
  ];

  return [
    ...powerDefs.map((p) => ({
      id: p.id,
      boardId: 'arduino-uno' as const,
      name: p.name,
      shortLabel: p.pin,
      pinNumber: p.pin,
      category: 'power-pin' as const,
      side: 'front' as const,
      description: p.desc,
      primaryFunction: p.fn,
      voltageSpec: p.volt,
      examples: p.ex,
      anchor: [p.x, 0.48, 2.28] as [number, number, number],
      badgeColor: '#f59e0b',
    })),
    ...analogDefs.map((a) => ({
      id: a.id,
      boardId: 'arduino-uno' as const,
      name: `Analog Pin ${a.pin}`,
      shortLabel: a.pin,
      pinNumber: a.pin,
      category: 'analog-pin' as const,
      side: 'front' as const,
      description: a.desc,
      primaryFunction: a.pin.includes('SDA') ? '10-bit ADC & I2C SDA' : a.pin.includes('SCL') ? '10-bit ADC & I2C SCL' : '10-bit Analog-to-Digital Input (0–5V)',
      voltageSpec: '0 – 5V Analog Input (10-bit: 4.88 mV/step)',
      examples: a.ex,
      anchor: [a.x, 0.48, 2.28] as [number, number, number],
      badgeColor: '#10b981',
    })),
  ];
}

export const ARDUINO_UNO_SPEC: HardwareBoardSpec = {
  id: 'arduino-uno',
  name: 'Arduino Uno R3',
  subtitle: 'ATmega328P 8-Bit Prototyping Board',
  mcu: 'ATmega328P (8-bit AVR)',
  operatingVoltage: '5V Logic (7–12V Input)',
  clockSpeed: '16 MHz',
  dimensionsMm: [68.6, 53.4],
  summary:
    'The industry-standard microcontroller learning board featuring 14 digital I/O pins, 6 analog inputs, hardware SPI/I2C/UART, and robust 5V CMOS logic.',
  accentColor: '#00979D',
  defaultLessonTitle: 'Arduino Uno R3 — Architecture, Power & GPIO Pinout',
  components: [
    {
      id: 'uno-mcu',
      boardId: 'arduino-uno',
      name: 'ATmega328P Microcontroller',
      shortLabel: 'ATmega328P',
      category: 'microcontroller',
      side: 'front',
      description:
        'The 28-pin DIP AVR microcontroller that executes your uploaded C++/Arduino firmware, manages timers, interrupts, ADC conversions, and GPIO states.',
      primaryFunction: 'Central 8-bit CPU, Flash Memory (32 KB), SRAM (2 KB) & Peripherals',
      voltageSpec: '5V Operating / 16 MHz Clock',
      examples: ['Running PID control loops', 'Sampling analog sensors at 10-bit resolution', 'Driving stepper motors'],
      anchor: [0.65, 0.42, 0.52],
      badgeColor: '#06b6d4',
    },
    {
      id: 'uno-usb',
      boardId: 'arduino-uno',
      name: 'USB-B Port & Serial Bridge',
      shortLabel: 'USB-B Port',
      category: 'connector',
      side: 'front',
      description:
        'Provides a rugged USB connection to your computer for flashing sketches via the ATmega16U2 USB-to-UART converter and streaming live Serial Monitor telemetry.',
      primaryFunction: 'Firmware Upload, UART Telemetry & 5V USB Power',
      voltageSpec: '5V DC (500 mA polyfuse protected)',
      examples: ['Uploading sketches from Arduino IDE', 'Logging sensor CSV data to a laptop'],
      anchor: [-3.1, 0.62, -0.95],
      badgeColor: '#94a3b8',
    },
    {
      id: 'uno-barrel',
      boardId: 'arduino-uno',
      name: 'DC Barrel Power Jack',
      shortLabel: 'DC Jack (7–12V)',
      category: 'power',
      side: 'front',
      description:
        '2.1mm center-positive barrel connector with reverse-polarity diode protection for standalone battery or wall-adapter operation.',
      primaryFunction: 'External Unregulated DC Power Input',
      voltageSpec: '7V – 12V DC Recommended (6–20V absolute limits)',
      examples: ['9V AC/DC wall adapter for permanent installations', '12V LiPo pack in mobile robotics'],
      anchor: [-2.95, 0.58, 1.55],
      badgeColor: '#f59e0b',
    },
    {
      id: 'uno-vreg',
      boardId: 'arduino-uno',
      name: 'NCP1117 5V Voltage Regulator',
      shortLabel: '5V Regulator',
      category: 'power',
      side: 'front',
      description:
        'Low-dropout linear voltage regulator that steps down 7–12V from the barrel jack or VIN into a stable, clean 5.0V rail for the microcontroller.',
      primaryFunction: 'Linear Step-Down Voltage Regulation (VIN -> 5V)',
      voltageSpec: 'Input 7–12V -> Output 5.0V (max ~800 mA thermal limit)',
      examples: ['Regulating 9V battery down to 5V logic', 'Preventing brownouts during sensor reads'],
      anchor: [-1.75, 0.34, 1.55],
      badgeColor: '#f97316',
    },
    {
      id: 'uno-reset-btn',
      boardId: 'arduino-uno',
      name: 'Reset Tactile Pushbutton',
      shortLabel: 'RESET Button',
      category: 'button',
      side: 'front',
      description:
        'Momentary tactile switch wired to the ATmega328P RESET pin; pressing it restarts the bootloader and re-runs setup() from the beginning.',
      primaryFunction: 'Manual Hardware Reset Trigger',
      voltageSpec: 'Active LOW (Pulls RESET to GND)',
      examples: ['Restarting a stalled sensor initialization', 'Re-running calibration in setup()'],
      anchor: [-2.85, 0.38, -2.0],
      badgeColor: '#ef4444',
    },
    {
      id: 'uno-crystal',
      boardId: 'arduino-uno',
      name: '16 MHz Quartz Crystal Oscillator',
      shortLabel: '16 MHz Crystal',
      category: 'interface',
      side: 'front',
      description:
        'Precision piezoelectric quartz resonator generating the exact 16,000,000 Hz clock ticks required for millis(), micros(), PWM, and baud-rate timing.',
      primaryFunction: 'System Clock Reference Generator',
      voltageSpec: '16.000 MHz ±30 ppm',
      examples: ['Accurate 115200 baud UART timing', 'Microsecond ultrasonic pulse measurement'],
      anchor: [-1.15, 0.32, -0.35],
      badgeColor: '#cbd5e1',
    },
    {
      id: 'uno-led-l',
      boardId: 'arduino-uno',
      name: 'Built-in User LED ("L")',
      shortLabel: 'LED L (D13)',
      category: 'led',
      side: 'front',
      description:
        'Surface-mount amber LED buffered through an op-amp and tied directly to Digital Pin 13 for instant visual debugging without external wiring.',
      primaryFunction: 'Status & Diagnostic Indicator on D13',
      voltageSpec: '5V Driven via LMV358 Comparator',
      examples: ['Heartbeat status blink', 'Error code flash pattern'],
      anchor: [-1.1, 0.25, -1.25],
      badgeColor: '#fbbf24',
    },
    {
      id: 'uno-icsp',
      boardId: 'arduino-uno',
      name: 'ICSP 6-Pin Programming Header',
      shortLabel: 'ICSP Header',
      category: 'interface',
      side: 'front',
      description:
        '2×3 pin In-Circuit Serial Programming header providing direct access to SPI (MOSI, MISO, SCK), RESET, 5V, and GND for bootloader flashing.',
      primaryFunction: 'Direct AVR Bootloader Flashing & SPI Bus',
      voltageSpec: '5V SPI Interface',
      examples: ['Burning a fresh Arduino bootloader', 'Shield SPI communication (Ethernet/Wi-Fi shields)'],
      anchor: [2.85, 0.42, 0.0],
      badgeColor: '#a855f7',
    },
    {
      id: 'uno-rear-solder',
      boardId: 'arduino-uno',
      name: 'Rear Through-Hole Solder Pads & Ground Plane',
      shortLabel: 'Rear PCB Layer',
      category: 'interface',
      side: 'rear',
      description:
        'Underside of the FR-4 PCB featuring wave-soldered DIP socket pins, mounting holes, copper ground pours, and silkscreen polarity labels.',
      primaryFunction: 'Mechanical Mounting & Power Distribution Layer',
      voltageSpec: '2-Layer 1.6mm FR-4 Fiberglass PCB',
      examples: ['Inspecting cold solder joints', 'Identifying GND vs 5V header alignment from underneath'],
      anchor: [0, -0.22, 0],
      badgeColor: '#22d3ee',
    },
    ...buildUnoDigitalPins(),
    ...buildUnoPowerAndAnalogPins(),
  ],
};

function buildEsp32Pins(): HardwareComponentSpec[] {
  const leftSide = [
    { id: 'esp-3v3', pin: '3V3', fn: 'Regulated 3.3V Power Output', volt: '3.3V DC (600 mA max)', cat: 'power-pin' as const, color: '#f59e0b' },
    { id: 'esp-en', pin: 'EN', fn: 'Chip Enable / Active-LOW Reset', volt: '3.3V Pull-up', cat: 'power-pin' as const, color: '#ef4444' },
    { id: 'esp-vp', pin: 'VP (GPIO36)', fn: 'Input-Only ADC1_CH0 Sensor Pin', volt: '0–3.3V Input Only', cat: 'analog-pin' as const, color: '#10b981' },
    { id: 'esp-vn', pin: 'VN (GPIO39)', fn: 'Input-Only ADC1_CH3 Sensor Pin', volt: '0–3.3V Input Only', cat: 'analog-pin' as const, color: '#10b981' },
    { id: 'esp-g34', pin: 'GPIO34', fn: 'Input-Only ADC1_CH6 (No Pull-up)', volt: '0–3.3V Input Only', cat: 'analog-pin' as const, color: '#10b981' },
    { id: 'esp-g35', pin: 'GPIO35', fn: 'Input-Only ADC1_CH7 (No Pull-up)', volt: '0–3.3V Input Only', cat: 'analog-pin' as const, color: '#10b981' },
    { id: 'esp-g32', pin: 'GPIO32', fn: 'ADC1_CH4 / Touch9 / RTC GPIO', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g33', pin: 'GPIO33', fn: 'ADC1_CH5 / Touch8 / PWM', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g25', pin: 'GPIO25 (DAC1)', fn: 'True 8-Bit Analog DAC1 Output & ADC2', volt: '0–3.3V Analog Out', cat: 'analog-pin' as const, color: '#a855f7' },
    { id: 'esp-g26', pin: 'GPIO26 (DAC2)', fn: 'True 8-Bit Analog DAC2 Output & ADC2', volt: '0–3.3V Analog Out', cat: 'analog-pin' as const, color: '#a855f7' },
    { id: 'esp-g27', pin: 'GPIO27', fn: 'GPIO / PWM / Touch7 / ADC2', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g14', pin: 'GPIO14', fn: 'HSPI CLK / Touch6 / PWM', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g12', pin: 'GPIO12', fn: 'HSPI MISO (Boot Strap Pin!)', volt: '3.3V Logic (Keep LOW at boot)', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-gnd-l', pin: 'GND (Left)', fn: 'Common Ground Reference', volt: '0V', cat: 'power-pin' as const, color: '#64748b' },
    { id: 'esp-vin', pin: 'VIN (5V)', fn: '5V Unregulated Supply Input', volt: '5.0V DC Input', cat: 'power-pin' as const, color: '#f59e0b' },
  ];

  const rightSide = [
    { id: 'esp-g23', pin: 'GPIO23 (MOSI)', fn: 'VSPI MOSI Hardware SPI Data Out', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g22', pin: 'GPIO22 (SCL)', fn: 'Default Hardware I2C Clock (SCL)', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#22d3ee' },
    { id: 'esp-tx0', pin: 'TX0 (GPIO1)', fn: 'UART0 Serial Transmit (USB Bridge)', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-rx0', pin: 'RX0 (GPIO3)', fn: 'UART0 Serial Receive (USB Bridge)', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g21', pin: 'GPIO21 (SDA)', fn: 'Default Hardware I2C Data (SDA)', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#22d3ee' },
    { id: 'esp-g19', pin: 'GPIO19 (MISO)', fn: 'VSPI MISO Hardware SPI Data In', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g18', pin: 'GPIO18 (SCK)', fn: 'VSPI SCLK Hardware SPI Clock', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g5', pin: 'GPIO5 (SS)', fn: 'VSPI Chip Select & PWM', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g17', pin: 'GPIO17 (TX2)', fn: 'UART2 Hardware Serial Transmit', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g16', pin: 'GPIO16 (RX2)', fn: 'UART2 Hardware Serial Receive', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g4', pin: 'GPIO4', fn: 'GPIO / Touch0 / ADC2 / PWM', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-g2', pin: 'GPIO2 (LED)', fn: 'Onboard Blue Status LED & Touch2', volt: '3.3V Logic', cat: 'led' as const, color: '#3b82f6' },
    { id: 'esp-g15', pin: 'GPIO15', fn: 'HSPI CS0 / PWM / Boot Log Control', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
    { id: 'esp-gnd-r', pin: 'GND (Right)', fn: 'Common Ground Reference', volt: '0V', cat: 'power-pin' as const, color: '#64748b' },
    { id: 'esp-g13', pin: 'GPIO13', fn: 'HSPI MOSI / Touch4 / ADC2', volt: '3.3V Logic', cat: 'gpio-pin' as const, color: '#38bdf8' },
  ];

  const makeSpecs = (
    list: Array<{
      id: string;
      pin: string;
      fn: string;
      volt: string;
      cat: HardwareComponentSpec['category'];
      color: string;
    }>,
    zCoord: number,
  ): HardwareComponentSpec[] =>
    list.map((item, idx) => {
      const xCoord = -1.75 + idx * 0.254;
      return {
        id: item.id,
        boardId: 'esp32',
        name: `ESP32 ${item.pin}`,
        shortLabel: item.pin,
        pinNumber: item.pin,
        category: item.cat,
        side: 'front',
        description: `${item.pin} on the ESP32 DevKit V1 perimeter header. Supports flexible ESP32 GPIO matrix remapping.`,
        primaryFunction: item.fn,
        voltageSpec: `${item.volt} (Warning: NOT 5V tolerant on GPIO!)`,
        examples: ['Wi-Fi telemetry sensor node', 'FreeRTOS interrupt or PWM task'],
        anchor: [xCoord, 0.28, zCoord],
        badgeColor: item.color,
      };
    });

  return [...makeSpecs(leftSide, -1.16), ...makeSpecs(rightSide, 1.16)];
}

export const ESP32_SPEC: HardwareBoardSpec = {
  id: 'esp32',
  name: 'ESP32 DevKit V1',
  subtitle: 'Dual-Core Wi-Fi + Bluetooth IoT Module',
  mcu: 'Xtensa Dual-Core 32-bit LX6',
  operatingVoltage: '3.3V Logic (5V USB Input)',
  clockSpeed: '240 MHz',
  dimensionsMm: [55, 28],
  summary:
    'Powerhouse connected IoT development board integrating dual-core 240 MHz processing, 802.11 b/g/n Wi-Fi, Bluetooth Low Energy, capacitive touch, DACs, and 12-bit ADCs.',
  accentColor: '#ef4444',
  defaultLessonTitle: 'ESP32 DevKit V1 — Wireless SoC, 3.3V Logic & GPIO Matrix',
  components: [
    {
      id: 'esp32-rf-shield',
      boardId: 'esp32',
      name: 'ESP-WROOM-32 Metal RF Shield',
      shortLabel: 'ESP-WROOM-32',
      category: 'microcontroller',
      side: 'front',
      description:
        'EMI-shielded module housing the ESP32-D0WDQ6 dual-core processor, 4 MB QSPI Flash, 520 KB SRAM, and 2.4 GHz radio transceiver.',
      primaryFunction: 'Dual-Core 240 MHz CPU + Wi-Fi & BLE Transceiver',
      voltageSpec: '3.3V Core Supply (peaks up to ~250 mA during Wi-Fi TX)',
      examples: ['MQTT / HTTPS cloud telemetry', 'BLE GATT beacon broadcasting', 'Real-time WebSocket edge server'],
      anchor: [-1.15, 0.36, 0],
      badgeColor: '#06b6d4',
    },
    {
      id: 'esp32-antenna',
      boardId: 'esp32',
      name: '2.4 GHz PCB Meander Antenna',
      shortLabel: '2.4 GHz Antenna',
      category: 'wireless',
      side: 'front',
      description:
        'Impedance-matched copper trace antenna etched directly onto the clearance zone of the module for 2.4 GHz Wi-Fi and Bluetooth communication.',
      primaryFunction: '2.4 GHz RF Signal Radiation & Reception',
      voltageSpec: '2400 – 2483.5 MHz ISM Band (+20 dBm max TX)',
      examples: ['Connecting to campus Wi-Fi APs', 'ESP-NOW peer-to-peer mesh networking'],
      anchor: [-2.38, 0.22, 0],
      badgeColor: '#38bdf8',
    },
    {
      id: 'esp32-usb',
      boardId: 'esp32',
      name: 'Micro-USB & CP2102 UART Bridge',
      shortLabel: 'Micro-USB Port',
      category: 'connector',
      side: 'front',
      description:
        'Delivers 5V power and connects to the Silicon Labs CP2102 bridge IC for high-speed firmware flashing and automatic DTR/RTS bootloader entry.',
      primaryFunction: 'Firmware Flashing, Serial Console & 5V Input',
      voltageSpec: '5V DC USB Bus',
      examples: ['Flashing MicroPython or ESP-IDF firmware', 'Debugging Wi-Fi IP assignment over Serial'],
      anchor: [2.48, 0.34, 0],
      badgeColor: '#94a3b8',
    },
    {
      id: 'esp32-vreg',
      boardId: 'esp32',
      name: 'AMS1117-3.3V Voltage Regulator',
      shortLabel: '3.3V LDO Regulator',
      category: 'power',
      side: 'front',
      description:
        'Linear regulator converting 5V USB/VIN power down to the strict 3.3V operating rail required by the ESP32 silicon.',
      primaryFunction: '5V to 3.3V Step-Down Regulation',
      voltageSpec: '3.3V Regulated Output (up to 800 mA)',
      examples: ['Powering the RF transmitter cleanly', 'Supplying external 3.3V I2C sensors'],
      anchor: [1.35, 0.24, -0.45],
      badgeColor: '#f59e0b',
    },
    {
      id: 'esp32-en-btn',
      boardId: 'esp32',
      name: 'EN (Reset) Pushbutton',
      shortLabel: 'EN Button',
      category: 'button',
      side: 'front',
      description:
        'Pulls the ESP32 Chip Enable (EN) pin to Ground to perform a hardware reboot of both CPU cores.',
      primaryFunction: 'Hardware Reboot / Reset',
      voltageSpec: '3.3V Active-LOW',
      examples: ['Restarting firmware after serial monitor opens'],
      anchor: [2.1, 0.26, -0.68],
      badgeColor: '#ef4444',
    },
    {
      id: 'esp32-boot-btn',
      boardId: 'esp32',
      name: 'BOOT (GPIO0) Pushbutton',
      shortLabel: 'BOOT Button',
      category: 'button',
      side: 'front',
      description:
        'Holding BOOT pulls GPIO0 LOW during reset, placing the ROM bootloader into UART firmware download mode.',
      primaryFunction: 'UART Bootloader Mode Selection (GPIO0)',
      voltageSpec: '3.3V Active-LOW',
      examples: ['Manual firmware flashing when auto-reset fails', 'User input button after boot'],
      anchor: [2.1, 0.26, 0.68],
      badgeColor: '#a855f7',
    },
    {
      id: 'esp32-led',
      boardId: 'esp32',
      name: 'Onboard Blue LED (GPIO 2)',
      shortLabel: 'Blue LED (IO2)',
      category: 'led',
      side: 'front',
      description:
        'Built-in blue indicator LED connected to GPIO 2, ideal for Wi-Fi connection status feedback.',
      primaryFunction: 'Programmable Status LED',
      voltageSpec: '3.3V Active-HIGH',
      examples: ['Rapid blink while connecting to Wi-Fi', 'Solid ON when MQTT broker is connected'],
      anchor: [1.7, 0.22, 0.45],
      badgeColor: '#3b82f6',
    },
    {
      id: 'esp32-rear-traces',
      boardId: 'esp32',
      name: 'Rear Copper Traces & Pin Legend',
      shortLabel: 'Rear Silkscreen',
      category: 'interface',
      side: 'rear',
      description:
        'Bottom PCB layer carrying high-current 3.3V/GND traces and clear white silkscreen pin labels visible when mounted on a breadboard.',
      primaryFunction: 'Pin Identification & Ground Return Plane',
      voltageSpec: 'Matte Black Solder Mask FR-4',
      examples: ['Verifying GPIO numbering from underside'],
      anchor: [0, -0.18, 0],
      badgeColor: '#22d3ee',
    },
    ...buildEsp32Pins(),
  ],
};

function buildRpiGpioHighlights(): HardwareComponentSpec[] {
  const keyPins: Array<{
    id: string;
    pinNum: number;
    row: 0 | 1; // 0 = bottom row (odd pins 1,3..39), 1 = top row (even pins 2,4..40)
    col: number; // 0..19
    label: string;
    fn: string;
    volt: string;
    cat: HardwareComponentSpec['category'];
    color: string;
  }> = [
    { id: 'rpi-pin1', pinNum: 1, row: 0, col: 0, label: 'Pin 1 (3V3)', fn: '3.3V Regulated Power', volt: '3.3V DC', cat: 'power-pin', color: '#f59e0b' },
    { id: 'rpi-pin2', pinNum: 2, row: 1, col: 0, label: 'Pin 2 (5V)', fn: '5V Power Rail (Direct from USB-C)', volt: '5.0V DC', cat: 'power-pin', color: '#ef4444' },
    { id: 'rpi-pin3', pinNum: 3, row: 0, col: 1, label: 'Pin 3 (GPIO2 / SDA1)', fn: 'I2C1 Serial Data with 1.8kΩ Pull-up', volt: '3.3V Logic', cat: 'gpio-pin', color: '#38bdf8' },
    { id: 'rpi-pin5', pinNum: 5, row: 0, col: 2, label: 'Pin 5 (GPIO3 / SCL1)', fn: 'I2C1 Serial Clock with 1.8kΩ Pull-up', volt: '3.3V Logic', cat: 'gpio-pin', color: '#38bdf8' },
    { id: 'rpi-pin6', pinNum: 6, row: 1, col: 2, label: 'Pin 6 (GND)', fn: 'Common Ground Reference', volt: '0V', cat: 'power-pin', color: '#64748b' },
    { id: 'rpi-pin8', pinNum: 8, row: 1, col: 3, label: 'Pin 8 (GPIO14 / TXD)', fn: 'Mini-UART / PL011 Serial Transmit', volt: '3.3V Logic', cat: 'gpio-pin', color: '#a855f7' },
    { id: 'rpi-pin10', pinNum: 10, row: 1, col: 4, label: 'Pin 10 (GPIO15 / RXD)', fn: 'Serial Console Receive', volt: '3.3V Logic', cat: 'gpio-pin', color: '#a855f7' },
    { id: 'rpi-pin11', pinNum: 11, row: 0, col: 5, label: 'Pin 11 (GPIO17)', fn: 'General-Purpose Digital I/O & SPI1 CE1', volt: '3.3V Logic', cat: 'gpio-pin', color: '#10b981' },
    { id: 'rpi-pin12', pinNum: 12, row: 1, col: 5, label: 'Pin 12 (GPIO18 / PWM0)', fn: 'Hardware PWM0 & I2S PCM Clock', volt: '3.3V Logic', cat: 'gpio-pin', color: '#10b981' },
    { id: 'rpi-pin19', pinNum: 19, row: 0, col: 9, label: 'Pin 19 (GPIO10 / MOSI)', fn: 'SPI0 Master-Out Slave-In', volt: '3.3V Logic', cat: 'gpio-pin', color: '#ec4899' },
    { id: 'rpi-pin21', pinNum: 21, row: 0, col: 10, label: 'Pin 21 (GPIO9 / MISO)', fn: 'SPI0 Master-In Slave-Out', volt: '3.3V Logic', cat: 'gpio-pin', color: '#ec4899' },
    { id: 'rpi-pin23', pinNum: 23, row: 0, col: 11, label: 'Pin 23 (GPIO11 / SCLK)', fn: 'SPI0 Serial Clock', volt: '3.3V Logic', cat: 'gpio-pin', color: '#ec4899' },
    { id: 'rpi-pin32', pinNum: 32, row: 1, col: 15, label: 'Pin 32 (GPIO12 / PWM0)', fn: 'Hardware PWM Channel 0', volt: '3.3V Logic', cat: 'gpio-pin', color: '#10b981' },
    { id: 'rpi-pin40', pinNum: 40, row: 1, col: 19, label: 'Pin 40 (GPIO21 / SCLK)', fn: 'Digital GPIO & I2S PCM_DOUT Audio', volt: '3.3V Logic', cat: 'gpio-pin', color: '#10b981' },
  ];

  return keyPins.map((p) => {
    const x = -3.45 + p.col * 0.254;
    const z = p.row === 1 ? -2.42 : -2.16;
    return {
      id: p.id,
      boardId: 'raspberry-pi-4',
      name: `GPIO Header ${p.label}`,
      shortLabel: p.label,
      pinNumber: `Physical #${p.pinNum}`,
      category: p.cat,
      side: 'front',
      description: `${p.label} on the 40-pin Raspberry Pi expansion header. All Raspberry Pi GPIO pins operate strictly at 3.3V CMOS levels.`,
      primaryFunction: p.fn,
      voltageSpec: `${p.volt} (16 mA max/pin, NOT 5V tolerant!)`,
      examples: ['Python gpiozero / RPi.GPIO sensor scripts', 'HAT expansion board bus'],
      anchor: [x, 0.56, z],
      badgeColor: p.color,
    };
  });
}

export const RASPBERRY_PI_4_SPEC: HardwareBoardSpec = {
  id: 'raspberry-pi-4',
  name: 'Raspberry Pi 4 Model B',
  subtitle: 'Quad-Core Linux Single-Board Computer',
  mcu: 'Broadcom BCM2711 (Quad Cortex-A72)',
  operatingVoltage: '5V / 3A USB-C (3.3V GPIO)',
  clockSpeed: '1.5 GHz (up to 1.8 GHz)',
  dimensionsMm: [85, 56],
  summary:
    'Full Linux-capable single-board computer featuring a quad-core 64-bit ARM CPU, dual 4K micro-HDMI, Gigabit Ethernet, USB 3.0, dual-band Wi-Fi, and a 40-pin GPIO header.',
  accentColor: '#e11d48',
  defaultLessonTitle: 'Raspberry Pi 4B — Embedded Linux SBC & 40-Pin GPIO',
  components: [
    {
      id: 'rpi-soc',
      boardId: 'raspberry-pi-4',
      name: 'Broadcom BCM2711 Quad-Core SoC',
      shortLabel: 'BCM2711 SoC',
      category: 'microcontroller',
      side: 'front',
      description:
        '64-bit ARM Cortex-A72 System-on-Chip with VideoCore VI GPU, hardware H.265 4K decoding, PCIe 2.0 lane, and peripheral controllers.',
      primaryFunction: 'Main 64-bit CPU, GPU & System Peripheral Controller',
      voltageSpec: '0.8–1.2V Core (PMIC regulated)',
      examples: ['Running Edge AI / OpenCV inference', 'Hosting Docker IoT dashboards & Node-RED'],
      anchor: [-1.15, 0.34, -0.2],
      badgeColor: '#06b6d4',
    },
    {
      id: 'rpi-ram',
      boardId: 'raspberry-pi-4',
      name: 'LPDDR4-3200 SDRAM Memory',
      shortLabel: 'LPDDR4 RAM',
      category: 'interface',
      side: 'front',
      description:
        'High-bandwidth LPDDR4 system memory package (available in 2GB, 4GB, or 8GB variants) positioned beside the BCM2711 SoC.',
      primaryFunction: 'Linux OS & Application System Memory',
      voltageSpec: '1.1V LPDDR4 Bus',
      examples: ['Buffering camera video frames', 'Running local MQTT brokers & databases'],
      anchor: [0.45, 0.28, -0.35],
      badgeColor: '#a855f7',
    },
    {
      id: 'rpi-wifi',
      boardId: 'raspberry-pi-4',
      name: 'Dual-Band Wi-Fi & Bluetooth 5.0 Shield',
      shortLabel: 'Wi-Fi / BT 5.0',
      category: 'wireless',
      side: 'front',
      description:
        'RF-shielded Cypress CYW43455 wireless chipset providing 2.4 GHz / 5.0 GHz 802.11ac Wi-Fi and Bluetooth 5.0 BLE connectivity.',
      primaryFunction: 'Dual-Band Wireless Networking & BLE',
      voltageSpec: '3.3V RF Sub-system',
      examples: ['Serving classroom web dashboards over 5 GHz Wi-Fi', 'Aggregating BLE sensor beacons'],
      anchor: [-3.15, 0.32, -1.05],
      badgeColor: '#38bdf8',
    },
    {
      id: 'rpi-usbc',
      boardId: 'raspberry-pi-4',
      name: 'USB-C Power Input (5V / 3A)',
      shortLabel: 'USB-C Power',
      category: 'power',
      side: 'front',
      description:
        'Primary power entry port feeding the onboard MaxLinear MxL7704 PMIC to generate all internal 3.3V, 1.8V, and core voltages.',
      primaryFunction: 'Primary 5V / 3A DC Power Supply Input',
      voltageSpec: '5.1V DC @ 3.0A Recommended',
      examples: ['Official 15W Raspberry Pi PSU', 'Powering USB 3.0 SSDs + GPIO HATs reliably'],
      anchor: [-3.05, 0.36, 2.35],
      badgeColor: '#f59e0b',
    },
    {
      id: 'rpi-hdmi0',
      boardId: 'raspberry-pi-4',
      name: 'Micro-HDMI Port 0 (Primary 4K60)',
      shortLabel: 'Micro-HDMI 0',
      category: 'connector',
      side: 'front',
      description:
        'Primary digital display output supporting up to 4K resolution at 60 Hz with CEC and multi-channel audio.',
      primaryFunction: '4K Digital Video & Audio Output',
      voltageSpec: 'TMDS 3.3V Differential Signaling',
      examples: ['Connecting primary lab monitor', 'Kiosk IoT status display'],
      anchor: [-1.75, 0.34, 2.35],
      badgeColor: '#94a3b8',
    },
    {
      id: 'rpi-hdmi1',
      boardId: 'raspberry-pi-4',
      name: 'Micro-HDMI Port 1 (Secondary 4K)',
      shortLabel: 'Micro-HDMI 1',
      category: 'connector',
      side: 'front',
      description:
        'Secondary micro-HDMI output enabling dual-display desktop or split telemetry monitoring setups.',
      primaryFunction: 'Dual-Monitor Video Output',
      voltageSpec: 'TMDS Differential Signaling',
      examples: ['Dual-screen coding + live Grafana dashboard'],
      anchor: [-0.4, 0.34, 2.35],
      badgeColor: '#94a3b8',
    },
    {
      id: 'rpi-eth',
      boardId: 'raspberry-pi-4',
      name: 'Gigabit Ethernet RJ45 Port',
      shortLabel: 'Gigabit Ethernet',
      category: 'connector',
      side: 'front',
      description:
        'True non-throttled 1000 Mbps Ethernet jack driven over a dedicated RGMII bus, plus PoE (Power over Ethernet) 4-pin header support.',
      primaryFunction: 'High-Speed Wired Networking (1 Gbps)',
      voltageSpec: 'IEEE 802.3ab Gigabit + PoE Ready',
      examples: ['Low-latency SSH & video streaming', 'Edge gateway bridging'],
      anchor: [3.4, 0.72, -1.55],
      badgeColor: '#10b981',
    },
    {
      id: 'rpi-usb3',
      boardId: 'raspberry-pi-4',
      name: 'Dual USB 3.0 Ports (Blue)',
      shortLabel: 'USB 3.0 x2',
      category: 'connector',
      side: 'front',
      description:
        'SuperSpeed 5 Gbps USB 3.0 ports driven via the VIA VL805 PCIe host controller for high-speed NVMe/SSD drives and AI accelerators.',
      primaryFunction: '5 Gbps SuperSpeed USB Host Interface',
      voltageSpec: '5V (1.2A combined across all 4 USB ports)',
      examples: ['Booting OS from fast USB 3.0 SSD', 'Connecting Coral USB TPU or 1080p webcam'],
      anchor: [3.45, 0.8, 0.25],
      badgeColor: '#2563eb',
    },
    {
      id: 'rpi-usb2',
      boardId: 'raspberry-pi-4',
      name: 'Dual USB 2.0 Ports',
      shortLabel: 'USB 2.0 x2',
      category: 'connector',
      side: 'front',
      description:
        '480 Mbps USB 2.0 host ports suited for keyboards, mice, Arduino serial bridges, and Zigbee/LoRa USB dongles.',
      primaryFunction: '480 Mbps USB Peripherals & Serial Bridges',
      voltageSpec: '5V USB Host',
      examples: ['Programming an Arduino Uno directly from Raspberry Pi', 'USB keyboard & mouse'],
      anchor: [3.45, 0.8, 1.75],
      badgeColor: '#cbd5e1',
    },
    {
      id: 'rpi-csi',
      boardId: 'raspberry-pi-4',
      name: 'MIPI CSI-2 Camera Connector',
      shortLabel: 'CSI Camera Port',
      category: 'interface',
      side: 'front',
      description:
        '15-pin 1mm pitch flat-flex ribbon connector for high-speed raw camera sensor input directly to the GPU ISP.',
      primaryFunction: 'Dedicated High-Bandwidth Camera Interface',
      voltageSpec: '1.2V / 3.3V MIPI Differential',
      examples: ['Raspberry Pi Camera Module v3 computer vision', 'Time-lapse robotics vision'],
      anchor: [0.45, 0.4, 1.55],
      badgeColor: '#22d3ee',
    },
    {
      id: 'rpi-dsi',
      boardId: 'raspberry-pi-4',
      name: 'MIPI DSI Display Connector',
      shortLabel: 'DSI Display Port',
      category: 'interface',
      side: 'front',
      description:
        '15-pin flat-flex ribbon interface dedicated to official Raspberry Pi capacitive touchscreens without using HDMI.',
      primaryFunction: 'Direct Embedded LCD Touchscreen Interface',
      voltageSpec: 'MIPI DSI Differential',
      examples: ['7-inch touchscreen IoT control panel'],
      anchor: [-3.75, 0.4, 0.0],
      badgeColor: '#22d3ee',
    },
    {
      id: 'rpi-microsd',
      boardId: 'raspberry-pi-4',
      name: 'MicroSD Card Slot (Underside)',
      shortLabel: 'MicroSD Slot (Rear)',
      category: 'interface',
      side: 'rear',
      description:
        'Springless push-pull MicroSD socket mounted on the rear PCB side; holds the Raspberry Pi OS root filesystem and boot EEPROM config.',
      primaryFunction: 'Primary OS Boot & Non-Volatile Storage',
      voltageSpec: '3.3V / 1.8V UHS-I SD Bus',
      examples: ['Booting Raspberry Pi OS 64-bit', 'Swapping preconfigured lab images'],
      anchor: [-3.75, -0.24, 0.0],
      badgeColor: '#fbbf24',
    },
    ...buildRpiGpioHighlights(),
  ],
};

export const HARDWARE_BOARDS: Record<BoardId, HardwareBoardSpec> = {
  'arduino-uno': ARDUINO_UNO_SPEC,
  'esp32': ESP32_SPEC,
  'raspberry-pi-4': RASPBERRY_PI_4_SPEC,
};

export const BOARD_LIST: HardwareBoardSpec[] = [
  ARDUINO_UNO_SPEC,
  ESP32_SPEC,
  RASPBERRY_PI_4_SPEC,
];

export const PRESET_QUIZZES: PresetQuiz[] = [
  {
    id: 'quiz-uno-pwm',
    boardId: 'arduino-uno',
    question: 'Which symbol on an Arduino Uno pin header indicates hardware PWM output capability?',
    options: ['An asterisk (*)', 'A tilde (~) such as D3~, D5~, D9~', 'A plus sign (+)', 'Only analog pins A0–A5'],
    correctIndex: 1,
    explanation: 'Pins marked with a tilde (~) — D3, D5, D6, D9, D10, and D11 — support hardware analogWrite() PWM.',
  },
  {
    id: 'quiz-uno-vin',
    boardId: 'arduino-uno',
    question: 'What is the recommended voltage range for the DC Barrel Jack or VIN pin on the Arduino Uno?',
    options: ['1.5V – 3.3V', '3.3V – 5V', '7V – 12V', '18V – 24V'],
    correctIndex: 2,
    explanation: 'The onboard NCP1117 linear regulator needs at least ~7V headroom to output a clean 5V, with 7–12V recommended.',
  },
  {
    id: 'quiz-esp32-logic',
    boardId: 'esp32',
    question: 'What is the safe GPIO logic voltage level for the ESP32 DevKit V1?',
    options: ['5.0V CMOS', '3.3V (NOT 5V tolerant)', '1.8V only', '12V industrial'],
    correctIndex: 1,
    explanation: 'ESP32 GPIO pins run strictly at 3.3V and are not 5V tolerant; use a level shifter for 5V sensors.',
  },
  {
    id: 'quiz-esp32-boot',
    boardId: 'esp32',
    question: 'Which button on the ESP32 DevKit V1 puts the chip into UART firmware download mode when held during reset?',
    options: ['EN button', 'BOOT (GPIO0) button', 'GPIO34 pin', 'AMS1117 regulator'],
    correctIndex: 1,
    explanation: 'Pulling GPIO0 LOW via the BOOT button during reset signals the ROM bootloader to accept new firmware.',
  },
  {
    id: 'quiz-rpi-storage',
    boardId: 'raspberry-pi-4',
    question: 'Where is the MicroSD card slot located on the Raspberry Pi 4 Model B?',
    options: ['Next to the USB 3.0 stack', 'On the underside (rear) below the DSI port', 'Inside the Ethernet jack', 'Between the two Micro-HDMI ports'],
    correctIndex: 1,
    explanation: 'Flipping to the Rear View reveals the MicroSD slot mounted on the underside of the PCB beneath the DSI connector.',
  },
  {
    id: 'quiz-rpi-power',
    boardId: 'raspberry-pi-4',
    question: 'Which port and power rating are officially recommended to power the Raspberry Pi 4 Model B?',
    options: ['Micro-USB 5V / 1A', 'USB-C 5.1V / 3A', 'GPIO Pin 1 (3.3V)', 'Micro-HDMI 0'],
    correctIndex: 1,
    explanation: 'The Raspberry Pi 4 uses a USB-C port rated for 5.1V at 3.0A to drive the quad-core SoC and USB 3.0 peripherals.',
  },
];
