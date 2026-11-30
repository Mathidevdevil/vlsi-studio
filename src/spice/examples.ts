export interface SpiceExample {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly netlist: string;
}

export const SPICE_EXAMPLES: readonly SpiceExample[] = [
  {
    id: 'rc_step',
    name: 'RC Step Response',
    description: '1 kΩ + 1 pF RC low-pass step response (τ = 1 ns)',
    netlist: `* RC Step Response (tau = 1ns)
Vin in 0 PULSE(0 1.8 0 1p 1p 10n 20n)
R1 in out 1k
C1 out 0 1p
.tran 20p 5n
.meas tran t_rise TRIG V(in) VAL=0.9 TARG V(out) VAL=0.9
.end`,
  },
  {
    id: 'cmos_inv',
    name: 'CMOS Inverter Transient',
    description: '180nm-style CMOS inverter transient switching with 50fF load',
    netlist: `* CMOS Inverter Transient
Vdd vdd 0 DC 1.8
Vin a 0 PULSE(0 1.8 0.5n 80p 80p 2n 4n)
Mp y a vdd vdd pmos_180 W=1.0u L=0.18u
Mn y a 0 0 nmos_180 W=0.8u L=0.18u
Cload y 0 50f
.tran 25p 8n
.meas tran max_y MAX V(y)
.end`,
  },
  {
    id: 'cs_ac',
    name: 'Common-Source Amplifier AC',
    description: 'NMOS common-source amplifier Bode magnitude & phase sweep',
    netlist: `* Common-Source Amplifier AC Response
Vdd vdd 0 DC 1.8
Vin in 0 DC 0.85 AC 1
Rd vdd out 5k
Mn out in 0 0 nmos_180 W=4u L=0.18u
Cload out 0 100f
.ac dec 20 1e4 1e10
.end`,
  },
  {
    id: 'ring_osc',
    name: '3-Stage Ring Oscillator',
    description: '3-stage CMOS inverter ring oscillator with initial seed',
    netlist: `* 3-Stage CMOS Ring Oscillator
.subckt INV a y vdd vss
Mp y a vdd vdd pmos_180 W=1.0u L=0.18u
Mn y a vss vss nmos_180 W=0.8u L=0.18u
C_load y vss 35f
.ends INV

Vdd vdd 0 DC 1.8
Vkick kick 0 PULSE(1.8 0 0 10p 10p 40p 100n)
Rk kick n1 2k
X1 n1 n2 vdd 0 INV
X2 n2 n3 vdd 0 INV
X3 n3 n1 vdd 0 INV
.tran 15p 6n
.end`,
  },
  {
    id: 'noise',
    name: 'Thermal & 1/f Noise',
    description: 'Common-source stage output & input-referred noise spectral density',
    netlist: `* MOSFET + Resistor Thermal & 1/f Noise
Vdd vdd 0 DC 1.8
Vin in 0 DC 0.85 AC 1
Rd vdd out 5k
Mn out in 0 0 nmos_180 W=4u L=0.18u
Cload out 0 100f
.noise V(out) Vin dec 15 1e2 1e9
.end`,
  },
];
