module superfast.local/node/account-proof-candidate

go 1.24.6

require (
	github.com/decred/dcrd/dcrec/secp256k1/v4 v4.4.0
	golang.org/x/crypto v0.33.0
	superfast.local/node v0.0.0
)

require golang.org/x/sys v0.30.0 // indirect

replace superfast.local/node => ../../../superfas-node
