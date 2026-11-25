/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/polliny.json`.
 */
export type Polliny = {
  "address": "97tN7SVTjskDDehMgZWFC2VVN9uRvVH1XC7HT7cbRq4B",
  "metadata": {
    "name": "polliny",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Polliny: onchain affiliate commissions for AI agents"
  },
  "instructions": [
    {
      "name": "cancelCommission",
      "discriminator": [
        212,
        246,
        181,
        124,
        1,
        92,
        94,
        23
      ],
      "accounts": [
        {
          "name": "attestor",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "shop",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  111,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "shop.authority",
                "account": "shop"
              }
            ]
          },
          "relations": [
            "commission"
          ]
        },
        {
          "name": "commission",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  115,
                  115,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "shop"
              },
              {
                "kind": "account",
                "path": "commission.orderRef",
                "account": "commission"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "refundAmount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "createShop",
      "discriminator": [
        83,
        215,
        157,
        151,
        185,
        162,
        84,
        154
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "shop",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  111,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "authority"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "shop"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "commissionBps",
          "type": "u16"
        },
        {
          "name": "holdSeconds",
          "type": "i64"
        }
      ]
    },
    {
      "name": "deposit",
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true,
          "relations": [
            "shop"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "shop",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  111,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "shop.authority",
                "account": "shop"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "from",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "shop"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initConfig",
      "discriminator": [
        23,
        235,
        115,
        232,
        168,
        96,
        1,
        231
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "treasury"
        },
        {
          "name": "program",
          "address": "97tN7SVTjskDDehMgZWFC2VVN9uRvVH1XC7HT7cbRq4B"
        },
        {
          "name": "programData"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "attestor",
          "type": "pubkey"
        },
        {
          "name": "feeBps",
          "type": "u16"
        }
      ]
    },
    {
      "name": "lockCommission",
      "discriminator": [
        99,
        228,
        146,
        227,
        219,
        125,
        73,
        168
      ],
      "accounts": [
        {
          "name": "attestor",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "shop",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  111,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "shop.authority",
                "account": "shop"
              }
            ]
          }
        },
        {
          "name": "agentWallet"
        },
        {
          "name": "agent",
          "docs": [
            "anything else fails as `AgentNotRegistered` (an `Account<Agent>` would",
            "fail with Anchor's generic AccountNotInitialized instead)."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "agentWallet"
              }
            ]
          }
        },
        {
          "name": "commission",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  115,
                  115,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "shop"
              },
              {
                "kind": "arg",
                "path": "orderRef"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "orderRef",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "orderSubtotal",
          "type": "u64"
        },
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "registerAgent",
      "discriminator": [
        135,
        157,
        66,
        195,
        2,
        113,
        175,
        30
      ],
      "accounts": [
        {
          "name": "wallet",
          "writable": true,
          "signer": true
        },
        {
          "name": "agent",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "wallet"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "release",
      "discriminator": [
        253,
        249,
        15,
        206,
        28,
        127,
        193,
        241
      ],
      "accounts": [
        {
          "name": "payer",
          "docs": [
            "Pays rent for the agent's token account if it does not exist yet."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "shop",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  111,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "shop.authority",
                "account": "shop"
              }
            ]
          },
          "relations": [
            "commission"
          ]
        },
        {
          "name": "commission",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  109,
                  109,
                  105,
                  115,
                  115,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "shop"
              },
              {
                "kind": "account",
                "path": "commission.orderRef",
                "account": "commission"
              }
            ]
          }
        },
        {
          "name": "agentWallet"
        },
        {
          "name": "agent",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "agentWallet"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "shop"
              }
            ]
          }
        },
        {
          "name": "agentToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "agentWallet"
              },
              {
                "kind": "const",
                "value": [
                  6,
                  221,
                  246,
                  225,
                  215,
                  101,
                  161,
                  147,
                  217,
                  203,
                  225,
                  70,
                  206,
                  235,
                  121,
                  172,
                  28,
                  180,
                  133,
                  237,
                  95,
                  91,
                  55,
                  145,
                  58,
                  140,
                  245,
                  133,
                  126,
                  255,
                  0,
                  169
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "treasury",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "updateConfig",
      "discriminator": [
        29,
        158,
        252,
        191,
        10,
        83,
        219,
        99
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "config"
          ]
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "attestor",
          "type": "pubkey"
        },
        {
          "name": "feeBps",
          "type": "u16"
        }
      ]
    },
    {
      "name": "updateShop",
      "discriminator": [
        198,
        28,
        146,
        6,
        97,
        168,
        11,
        87
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true,
          "relations": [
            "shop"
          ]
        },
        {
          "name": "shop",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  111,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "shop.authority",
                "account": "shop"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "commissionBps",
          "type": "u16"
        },
        {
          "name": "holdSeconds",
          "type": "i64"
        }
      ]
    },
    {
      "name": "withdraw",
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true,
          "relations": [
            "shop"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "shop",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  111,
                  112
                ]
              },
              {
                "kind": "account",
                "path": "shop.authority",
                "account": "shop"
              }
            ]
          }
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "shop"
              }
            ]
          }
        },
        {
          "name": "to",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "agent",
      "discriminator": [
        47,
        166,
        112,
        147,
        155,
        197,
        86,
        7
      ]
    },
    {
      "name": "commission",
      "discriminator": [
        152,
        254,
        124,
        223,
        255,
        105,
        124,
        133
      ]
    },
    {
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "shop",
      "discriminator": [
        57,
        31,
        123,
        216,
        254,
        72,
        11,
        77
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "unauthorized",
      "msg": "Signer is not allowed to perform this action"
    },
    {
      "code": 6001,
      "name": "invalidBps",
      "msg": "Basis points must be at most 10000"
    },
    {
      "code": 6002,
      "name": "invalidHold",
      "msg": "Hold period must not be negative"
    },
    {
      "code": 6003,
      "name": "insufficientFreeBalance",
      "msg": "Shop free balance is too low"
    },
    {
      "code": 6004,
      "name": "notLocked",
      "msg": "Commission is not locked"
    },
    {
      "code": 6005,
      "name": "stillHeld",
      "msg": "Commission is still in its hold period"
    },
    {
      "code": 6006,
      "name": "invalidRefund",
      "msg": "Refund amount is invalid"
    },
    {
      "code": 6007,
      "name": "agentNotRegistered",
      "msg": "Agent is not registered"
    },
    {
      "code": 6008,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6009,
      "name": "holdWindowPassed",
      "msg": "Hold period has ended; the commission can no longer be cancelled"
    }
  ],
  "types": [
    {
      "name": "agent",
      "docs": [
        "A registered agent wallet and its earnings counters."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "wallet",
            "type": "pubkey"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "orders",
            "docs": [
              "Orders locked for this agent (unfunded orders excluded)."
            ],
            "type": "u64"
          },
          {
            "name": "amountEarned",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "commission",
      "docs": [
        "One attested order's commission, keyed by shop and order reference."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "shop",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "docs": [
              "Agent wallet that earns the commission."
            ],
            "type": "pubkey"
          },
          {
            "name": "orderRef",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "orderSubtotal",
            "type": "u64"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "feeBps",
            "docs": [
              "Platform fee snapshotted from `Config` at lock time, so later config",
              "changes cannot touch commissions that are already locked."
            ],
            "type": "u16"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "commissionStatus"
              }
            }
          },
          {
            "name": "lockedAt",
            "type": "i64"
          },
          {
            "name": "unlockTs",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "commissionStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "locked"
          },
          {
            "name": "cancelled"
          },
          {
            "name": "released"
          },
          {
            "name": "unfunded"
          }
        ]
      }
    },
    {
      "name": "config",
      "docs": [
        "Global program settings, one per deployment."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "attestor",
            "docs": [
              "Backend signer allowed to lock and cancel commissions."
            ],
            "type": "pubkey"
          },
          {
            "name": "feeBps",
            "docs": [
              "Platform fee taken from each released commission."
            ],
            "type": "u16"
          },
          {
            "name": "treasury",
            "docs": [
              "USDC token account that receives platform fees."
            ],
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "shop",
      "docs": [
        "A merchant's commission budget and reputation counters."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "commissionBps",
            "type": "u16"
          },
          {
            "name": "holdSeconds",
            "docs": [
              "Seconds a locked commission waits before it can be released."
            ],
            "type": "i64"
          },
          {
            "name": "freeBalance",
            "docs": [
              "Vault tokens the shop may withdraw or lock for new commissions."
            ],
            "type": "u64"
          },
          {
            "name": "lockedBalance",
            "docs": [
              "Vault tokens reserved for commissions not yet released or cancelled."
            ],
            "type": "u64"
          },
          {
            "name": "ordersLocked",
            "type": "u64"
          },
          {
            "name": "ordersCancelled",
            "type": "u64"
          },
          {
            "name": "ordersUnfunded",
            "type": "u64"
          },
          {
            "name": "amountReleased",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "vaultBump",
            "type": "u8"
          }
        ]
      }
    }
  ]
};
