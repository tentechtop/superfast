import styled from 'styled-components';

const OfflineAlertWrapper = styled.div`
  background-color: #7084ff;
  border-radius: 8px;
  padding: 12px;
  font-size: 13px;
  color: #fff;
  margin-bottom: 22px;
  display: flex;
  line-height: 130%;
  img {
    width: 12px;
    height: 12px;
    margin-right: 7px;
    margin-top: 1px;
  }
`;

const OfflineAlert = () => {
  return (
    <OfflineAlertWrapper>
      <img src="superfast-internal://assets/icons/home/offline-alert.svg" alt="" />
      Development preview. Asset prices and transaction simulation use public
      wallet services. Add your superfast network in Settings; no production
      network or automatic update service is configured.
    </OfflineAlertWrapper>
  );
};

export default OfflineAlert;
