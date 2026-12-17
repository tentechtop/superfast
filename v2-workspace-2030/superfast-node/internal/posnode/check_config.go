package posnode

// CheckConfig performs local validation without opening a ledger, dialing peers,
// signing or starting a listener. Ownership checks may read the configured local
// keystore to verify the actual peer identity.
func CheckConfig(path string) error {
	config, err := loadNodeConfig(path)
	if err != nil {
		return err
	}
	if err := validateStartupProtocol(config); err != nil {
		return err
	}
	_, err = config.Logging.Resolve(config.DataPath)
	return err
}
