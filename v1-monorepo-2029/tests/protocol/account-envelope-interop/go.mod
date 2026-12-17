module superfast.local/node/account-envelope-interop

go 1.24.6

require superfast.local/node/account-proof-candidate v0.0.0

require (
	github.com/decred/dcrd/dcrec/secp256k1/v4 v4.4.0 // indirect
	golang.org/x/crypto v0.33.0 // indirect
	golang.org/x/sys v0.30.0 // indirect
	superfast.local/node v0.0.0 // indirect
)

replace superfast.local/node => ../../../superfas-node

replace superfast.local/node/account-proof-candidate => ../account-proof-candidate
