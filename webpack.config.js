const path = require('path');

module.exports = {
  entry: {
    desktop: './src/desktop.tsx',
    config: './src/config.tsx'
  },
  output: {
    path: path.resolve(__dirname, 'src/js'),
    filename: '[name].js'
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx']
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: 'ts-loader',
        exclude: /node_modules/
      },
      {
        test: /\.css$/,
        use: ['style-loader', 'css-loader']
      }
    ]
  },
  externals: {
    'kintone': 'kintone'
  },
  mode: 'production',
  devtool: 'source-map'
};
