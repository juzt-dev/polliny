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
    "description": "Polliny: USDC escrow for on-chain research rewards"
  },
  "instructions": [
    {
      "name": "allocateReward",
      "discriminator": [
        68,
        207,
        168,
        44,
        221,
        213,
        46,
        217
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
          "name": "rewardVault",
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
                "path": "rewardVault.authority",
                "account": "rewardVault"
              }
            ]
          },
          "relations": [
            "study"
          ]
        },
        {
          "name": "study",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  117,
                  100,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "rewardVault"
              },
              {
                "kind": "account",
                "path": "study.studyId",
                "account": "study"
              }
            ]
          }
        },
        {
          "name": "participantWallet"
        },
        {
          "name": "participant",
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
                "path": "participantWallet"
              }
            ]
          }
        },
        {
          "name": "reward",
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
                "path": "rewardVault"
              },
              {
                "kind": "arg",
                "path": "rewardRef"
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
          "name": "rewardRef",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "closeStudy",
      "discriminator": [
        220,
        240,
        58,
        21,
        46,
        1,
        126,
        212
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true,
          "relations": [
            "rewardVault"
          ]
        },
        {
          "name": "rewardVault",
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
                "path": "rewardVault.authority",
                "account": "rewardVault"
              }
            ]
          },
          "relations": [
            "study"
          ]
        },
        {
          "name": "study",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  117,
                  100,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "rewardVault"
              },
              {
                "kind": "account",
                "path": "study.studyId",
                "account": "study"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "createStudy",
      "discriminator": [
        35,
        135,
        157,
        59,
        235,
        207,
        253,
        28
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true,
          "relations": [
            "rewardVault"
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
          "name": "rewardVault",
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
                "path": "rewardVault.authority",
                "account": "rewardVault"
              }
            ]
          }
        },
        {
          "name": "study",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  116,
                  117,
                  100,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "rewardVault"
              },
              {
                "kind": "arg",
                "path": "studyId"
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
          "name": "studyId",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "rewardUnits",
          "type": "u64"
        },
        {
          "name": "maxRewards",
          "type": "u32"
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
            "rewardVault"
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
          "name": "rewardVault",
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
                "path": "rewardVault.authority",
                "account": "rewardVault"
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
                "path": "rewardVault"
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
      "name": "openRewardVault",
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
          "name": "rewardVault",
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
                "path": "rewardVault"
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
          "name": "reserved",
          "type": {
            "array": [
              "u8",
              10
            ]
          }
        }
      ]
    },
    {
      "name": "payReward",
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
            "Pays rent for the participant's token account if it does not exist yet."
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
          "name": "rewardVault",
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
                "path": "rewardVault.authority",
                "account": "rewardVault"
              }
            ]
          },
          "relations": [
            "reward"
          ]
        },
        {
          "name": "reward",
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
                "path": "rewardVault"
              },
              {
                "kind": "account",
                "path": "reward.reference",
                "account": "reward"
              }
            ]
          }
        },
        {
          "name": "participantWallet"
        },
        {
          "name": "participant",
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
                "path": "participantWallet"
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
                "path": "rewardVault"
              }
            ]
          }
        },
        {
          "name": "participantToken",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "participantWallet"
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
      "name": "registerParticipant",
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
          "name": "participant",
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
            "rewardVault"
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
          "name": "rewardVault",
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
                "path": "rewardVault.authority",
                "account": "rewardVault"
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
                "path": "rewardVault"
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
      "name": "participant",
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
      "name": "reward",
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
      "name": "rewardVault",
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
    },
    {
      "name": "study",
      "discriminator": [
        106,
        2,
        73,
        193,
        206,
        176,
        189,
        46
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
      "code": 6003,
      "name": "insufficientFreeBalance",
      "msg": "Reward vault's free balance is too low"
    },
    {
      "code": 6004,
      "name": "notAllocated",
      "msg": "Reward is not allocated"
    },
    {
      "code": 6005,
      "name": "notPayableYet",
      "msg": "Reward is not payable yet"
    },
    {
      "code": 6007,
      "name": "participantNotRegistered",
      "msg": "Participant is not registered"
    },
    {
      "code": 6008,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6010,
      "name": "invalidStudy",
      "msg": "A study needs a positive reward and at least one participant"
    },
    {
      "code": 6011,
      "name": "studyClosed",
      "msg": "The study is closed"
    },
    {
      "code": 6012,
      "name": "studyFull",
      "msg": "Every reward of the study is already allocated"
    },
    {
      "code": 6013,
      "name": "invalidRewardRef",
      "msg": "The reward reference does not match the study and wallet"
    }
  ],
  "types": [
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
              "Backend signer allowed to allocate study rewards."
            ],
            "type": "pubkey"
          },
          {
            "name": "feeBps",
            "docs": [
              "Platform fee taken from each paid reward."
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
      "name": "participant",
      "docs": [
        "A registered participant wallet and its reward totals."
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
            "name": "rewardsAllocated",
            "docs": [
              "Rewards allocated to this wallet."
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
      "name": "reward",
      "docs": [
        "One allocation, keyed by the sponsor's reward vault and reward reference."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "rewardVault",
            "type": "pubkey"
          },
          {
            "name": "participant",
            "docs": [
              "Participant wallet that receives the reward."
            ],
            "type": "pubkey"
          },
          {
            "name": "reference",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "rewardUnits",
            "type": "u64"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "feeBps",
            "docs": [
              "Snapshotted fee so later config changes cannot affect an existing allocation."
            ],
            "type": "u16"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "rewardStatus"
              }
            }
          },
          {
            "name": "allocatedAt",
            "type": "i64"
          },
          {
            "name": "payableAt",
            "docs": [
              "Earliest payout time stored on the allocation."
            ],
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
      "name": "rewardStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "allocated"
          },
          {
            "name": "reserved1"
          },
          {
            "name": "paid"
          },
          {
            "name": "reserved3"
          }
        ]
      }
    },
    {
      "name": "rewardVault",
      "docs": [
        "A sponsor's USDC budget. Keep the discriminator and layout of deployed accounts."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "reservedTerms",
            "docs": [
              "Reserved bytes in the deployed layout."
            ],
            "type": {
              "array": [
                "u8",
                10
              ]
            }
          },
          {
            "name": "freeBalance",
            "docs": [
              "Vault tokens the sponsor may withdraw or reserve for studies."
            ],
            "type": "u64"
          },
          {
            "name": "lockedBalance",
            "docs": [
              "Vault tokens allocated to participants but not yet paid."
            ],
            "type": "u64"
          },
          {
            "name": "rewardsAllocated",
            "type": "u64"
          },
          {
            "name": "reservedCounters",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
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
    },
    {
      "name": "study",
      "docs": [
        "A research study's reward budget, reserved out of the sponsor's vault."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "rewardVault",
            "type": "pubkey"
          },
          {
            "name": "studyId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "rewardUnits",
            "docs": [
              "What each participant receives."
            ],
            "type": "u64"
          },
          {
            "name": "grossUnits",
            "docs": [
              "What each allocation locks: the reward plus the fee at `fee_bps`."
            ],
            "type": "u64"
          },
          {
            "name": "feeBps",
            "docs": [
              "`Config.fee_bps` when the study was created; every reward pays at this fee."
            ],
            "type": "u16"
          },
          {
            "name": "maxRewards",
            "type": "u32"
          },
          {
            "name": "rewardsAllocated",
            "type": "u32"
          },
          {
            "name": "reservedUnits",
            "docs": [
              "Vault tokens still held for this study's unallocated rewards."
            ],
            "type": "u64"
          },
          {
            "name": "closed",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    }
  ]
};
