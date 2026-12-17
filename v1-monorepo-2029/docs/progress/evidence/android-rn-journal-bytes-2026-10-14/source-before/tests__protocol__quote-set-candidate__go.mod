module superfast.local/node/quote-set-candidate

go 1.24.6

require (
	superfast.local/bls-point-candidate v0.0.0
	superfast.local/node v0.0.0
	superfast.local/node/quote-proof-candidate v0.0.0
)

require (
	github.com/bits-and-blooms/bitset v1.20.0 // indirect
	github.com/consensys/gnark-crypto v0.19.2 // indirect
	golang.org/x/sys v0.30.0 // indirect
)

replace superfast.local/bls-point-candidate => ../bls-point-candidate

replace superfast.local/node => ../../../superfas-node

replace superfast.local/node/quote-proof-candidate => ../quote-proof-candidate
