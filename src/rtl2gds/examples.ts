export interface VerilogExample {
  readonly id: string;
  readonly name: string;
  readonly topModule: string;
  readonly code: string;
}

export const VERILOG_EXAMPLES: readonly VerilogExample[] = [
  {
    id: 'counter',
    name: '2-Bit Counter',
    topModule: 'counter2',
    code: `module counter2 (
  input wire clk,
  input wire rst,
  output reg [1:0] q
);
  always @(posedge clk) begin
    if (rst)
      q <= 2'b00;
    else
      q <= q + 2'b01;
  end
endmodule`,
  },
  {
    id: 'inv_basic',
    name: 'CMOS Inverter (1-Bit)',
    topModule: 'inv_basic',
    code: `module inv_basic (
  input wire a,
  output wire y
);
  assign y = ~a;
endmodule`,
  },
  {
    id: 'counter4',
    name: '4-Bit Counter',
    topModule: 'counter4',
    code: `module counter4 (
  input wire clk,
  input wire rst,
  output reg [3:0] q
);
  always @(posedge clk) begin
    if (rst)
      q <= 4'b0000;
    else
      q <= q + 4'b0001;
  end
endmodule`,
  },
  {
    id: 'risc_alu4',
    name: '4-Bit RISC ALU',
    topModule: 'risc_alu4',
    code: `module risc_alu4 (
  input wire [3:0] a,
  input wire [3:0] b,
  input wire op,
  output wire [3:0] y
);
  assign y = op ? ~(a | b) : ~(a & b);
endmodule`,
  },
  {
    id: 'alu',
    name: '2-Bit Combinational ALU',
    topModule: 'alu2',
    code: `module alu2 (
  input wire a0, a1, b0, b1, op,
  output wire y0, y1
);
  // op=0: NAND, op=1: NOR
  assign y0 = op ? ~(a0 | b0) : ~(a0 & b0);
  assign y1 = op ? ~(a1 | b1) : ~(a1 & b1);
endmodule`,
  },
  {
    id: 'fsm',
    name: '2-State Sequence Detector FSM',
    topModule: 'fsm_det',
    code: `module fsm_det (
  input wire clk,
  input wire din,
  output wire match
);
  reg state;
  always @(posedge clk) begin
    state <= din;
  end
  assign match = state & din;
endmodule`,
  },
];
